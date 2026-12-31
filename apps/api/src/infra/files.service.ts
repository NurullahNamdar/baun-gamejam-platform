import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FileBucket } from '@gj/shared';
import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { fileTypeFromFile } from 'file-type';
import sharp from 'sharp';
import { AppError } from '../common/errors.js';
import type { Config } from '../config.js';
import type { Database, Executor } from '../db/client.js';
import { files } from '../db/schema/index.js';
import { CONFIG, DB } from './tokens.js';

export type FileRow = typeof files.$inferSelect;
type Kind = 'transcript' | 'image' | 'media' | 'material' | 'build';

const IMAGES = { 'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'] };
const VIDEOS = { 'video/mp4': ['mp4', 'm4v'], 'video/webm': ['webm'] };
const PDF = { 'application/pdf': ['pdf'] };
const ZIP = { 'application/zip': ['zip'] };
const OFFICE = {
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['pptx'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
};
const ALLOWED: Record<Kind, Record<string, string[]>> = {
  transcript: PDF, image: IMAGES, media: { ...IMAGES, ...VIDEOS }, material: { ...PDF, ...OFFICE, ...ZIP, ...IMAGES, ...VIDEOS }, build: ZIP,
};
/** PDF içinde çalıştırılabilir içerik belirtileri ve zararlı yazılım test imzası. */
const UNSAFE_PDF = /\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction\s*<<[^>]*\/S\s*\/(JavaScript|Launch))\b/;
const EICAR = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE';

@Injectable()
export class FilesService {
  readonly root: string;

  constructor(@Inject(DB) private readonly db: Database, @Inject(CONFIG) config: Config) {
    this.root = path.resolve(config.STORAGE_DIR);
  }

  static tmpDir(storageDir: string): string {
    return path.join(path.resolve(storageDir), 'tmp');
  }

  /** objectKey her zaman sunucuda üretilir; kullanıcıdan gelen ad dosya yoluna karışmaz. */
  pathOf(bucket: FileBucket, key: string): string {
    const full = path.resolve(this.root, bucket.toLowerCase(), key);
    if (!full.startsWith(path.join(this.root, bucket.toLowerCase()) + path.sep)) throw new AppError('NOT_FOUND');
    return full;
  }

  /**
   * Yükleme zinciri: boyut → içerikten tür tespiti → izin listesi → uzantı eşleşmesi → içerik taraması → kota
   * → görseller yeniden kodlanır (EXIF ve gömülü içerik temizlenir) → güvenli adla taşınır.
   */
  async store(upload: Express.Multer.File | undefined, options: { kind: Kind; bucket: FileBucket; ownerId: string; maxMb: number; quotaMb?: number }): Promise<FileRow> {
    if (!upload) throw new AppError('VALIDATION', { fields: { file: 'Dosya seçin.' } });
    try {
      if (upload.size > options.maxMb * 1024 * 1024) throw new AppError('FILE_TOO_LARGE');
      const detected = await fileTypeFromFile(upload.path);
      const extensions = detected && ALLOWED[options.kind][detected.mime];
      const extension = path.extname(upload.originalname).slice(1).toLowerCase();
      if (!detected || !extensions?.includes(extension)) throw new AppError('FILE_TYPE');
      await this.scan(upload.path, detected.mime);

      let mime = detected.mime as string;
      let source = upload.path;
      const key = `${new Date().getUTCFullYear()}/${randomUUID()}`;
      let thumbKey: string | null = null;
      const isImage = mime in IMAGES;
      if (isImage) {
        mime = 'image/webp';
        source = `${upload.path}.webp`;
        await this.encode(upload.path, source, 2000, 82);
      }
      const objectKey = `${key}.${isImage ? 'webp' : extensions[0]}`;
      const target = this.pathOf(options.bucket, objectKey);
      await mkdir(path.dirname(target), { recursive: true });
      if (isImage) {
        thumbKey = `${key}.thumb.webp`;
        await this.encode(upload.path, this.pathOf(options.bucket, thumbKey), 640, 74);
      }
      const { size } = await stat(source);
      if (options.quotaMb) await this.checkQuota(options.ownerId, size, options.quotaMb);
      const digest = createHash('sha256');
      await pipeline(createReadStream(source), digest);
      await rename(source, target);
      const [row] = await this.db.insert(files).values({
        bucket: options.bucket, objectKey, thumbKey, mime, sizeBytes: size, sha256: digest.digest('hex'), ownerId: options.ownerId,
        originalName: upload.originalname.normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(-120),
      }).returning();
      return row!;
    } finally {
      await rm(upload.path, { force: true });
      await rm(`${upload.path}.webp`, { force: true });
    }
  }

  private async encode(from: string, to: string, max: number, quality: number): Promise<void> {
    try {
      await sharp(from, { limitInputPixels: 50_000_000 }).rotate().resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true }).webp({ quality }).toFile(to);
    } catch {
      throw new AppError('FILE_UNSAFE');
    }
  }

  private async scan(file: string, mime: string): Promise<void> {
    const handle = await open(file);
    try {
      const { size } = await handle.stat();
      const chunk = Buffer.alloc(1024 * 1024);
      let tail = '';
      for (let offset = 0; offset < size; offset += chunk.length) {
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, offset);
        const text = tail + chunk.toString('latin1', 0, bytesRead);
        if (text.includes(EICAR) || (mime === 'application/pdf' && UNSAFE_PDF.test(text))) throw new AppError('FILE_UNSAFE');
        tail = text.slice(-256);
      }
    } finally {
      await handle.close();
    }
  }

  private async checkQuota(ownerId: string, adding: number, quotaMb: number): Promise<void> {
    const [row] = await this.db.select({ used: sql<string>`coalesce(sum(${files.sizeBytes}), 0)` }).from(files).where(eq(files.ownerId, ownerId));
    if (Number(row?.used ?? 0) + adding > quotaMb * 1024 * 1024) throw new AppError('STORAGE_QUOTA');
  }

  async find(id: string): Promise<FileRow | undefined> {
    return (await this.db.select().from(files).where(eq(files.id, id)).limit(1))[0];
  }

  /** Yetki kontrolü çağırana aittir; bu metot yalnızca dosyayı güvenli başlıklarla gönderir. */
  send(res: Response, file: FileRow, options: { thumb?: boolean; inline?: boolean } = {}): void {
    const isPublic = file.bucket === 'PUBLIC';
    res.set({
      'Content-Type': options.thumb && file.thumbKey ? 'image/webp' : file.mime,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': isPublic ? 'public, max-age=31536000, immutable' : 'private, no-store',
      'Content-Disposition': `${options.inline || isPublic ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
    });
    const target = this.pathOf(file.bucket, options.thumb && file.thumbKey ? file.thumbKey : file.objectKey);
    res.sendFile(target, { dotfiles: 'deny', cacheControl: false }, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  }

  async remove(ex: Executor, id: string): Promise<void> {
    const [row] = await ex.delete(files).where(eq(files.id, id)).returning();
    if (!row) return;
    await rm(this.pathOf(row.bucket, row.objectKey), { force: true });
    if (row.thumbKey) await rm(this.pathOf(row.bucket, row.thumbKey), { force: true });
  }
}
