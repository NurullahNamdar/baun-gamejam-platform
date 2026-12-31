import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import express, { type NextFunction, type Request, type Response } from 'express';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import { AppError } from '../../common/errors.js';
import type { Config } from '../../config.js';

const EXTENSIONS = new Set([
  'html', 'js', 'mjs', 'css', 'json', 'wasm', 'data', 'mem', 'pck', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'mp3', 'ogg', 'wav', 'm4a', 'mp4', 'webm',
  'ttf', 'otf', 'woff', 'woff2', 'txt', 'xml', 'glb', 'gltf', 'bin', 'atlas', 'fnt', 'map', 'unityweb', 'br', 'gz',
]);
const MAX_FILES = 3000;
const openZip = promisify<string, yauzl.Options, ZipFile>(yauzl.open);

async function readEntries(zip: ZipFile): Promise<Entry[]> {
  return new Promise((resolve, reject) => {
    const entries: Entry[] = [];
    zip.on('entry', (entry: Entry) => {
      entries.push(entry);
      if (entries.length > MAX_FILES) reject(new AppError('FILE_UNSAFE', { message: 'Pakette çok fazla dosya var.' }));
      else zip.readEntry();
    });
    zip.on('end', () => resolve(entries));
    zip.on('error', () => reject(new AppError('FILE_UNSAFE')));
    zip.readEntry();
  });
}

/**
 * Paketi açar; index.html yoksa null döner (yalnızca indirilebilir sürüm). Hiçbir oyun kodu sunucuda çalıştırılmaz.
 * Korunanlar: klasör dışına yazma (zip-slip), sembolik bağlantı, izinsiz uzantı, dosya sayısı ve açılmış boyut (zip bombası).
 */
export async function unpackHtml5(zipPath: string, targetDir: string, maxBytes: number): Promise<boolean> {
  let zip: ZipFile;
  try { zip = await openZip(zipPath, { lazyEntries: true, autoClose: false, strictFileNames: true, validateEntrySizes: true }); } catch { throw new AppError('FILE_UNSAFE'); }
  try {
    const all = (await readEntries(zip)).filter((e) => !e.fileName.startsWith('__MACOSX/') && !e.fileName.endsWith('.DS_Store'));
    const files = all.filter((e) => !e.fileName.endsWith('/'));
    const indexes = files.map((e) => e.fileName).filter((n) => /(^|\/)index\.html$/i.test(n)).sort((a, b) => a.split('/').length - b.split('/').length);
    if (indexes.length === 0) return false;
    const prefix = indexes[0]!.slice(0, -'index.html'.length);
    let total = 0;
    for (const entry of files) {
      const isLink = ((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000;
      if (isLink || path.isAbsolute(entry.fileName) || entry.fileName.split(/[\\/]/).includes('..')) throw new AppError('FILE_UNSAFE');
      if (!entry.fileName.startsWith(prefix)) continue;
      const extension = path.extname(entry.fileName).slice(1).toLowerCase();
      if (!EXTENSIONS.has(extension)) throw new AppError('FILE_UNSAFE', { message: `HTML5 paketinde izin verilmeyen dosya: .${extension || '(uzantısız)'}` });
      total += entry.uncompressedSize;
      if (total > maxBytes) throw new AppError('FILE_TOO_LARGE', { message: 'Paketin açılmış hali izin verilen boyutu aşıyor.' });
    }
    const root = path.resolve(targetDir);
    const openEntry = promisify(zip.openReadStream.bind(zip) as (e: Entry, cb: (err: Error | null, s?: NodeJS.ReadableStream) => void) => void);
    for (const entry of files) {
      if (!entry.fileName.startsWith(prefix)) continue;
      const target = path.resolve(root, entry.fileName.slice(prefix.length));
      if (!target.startsWith(root + path.sep)) throw new AppError('FILE_UNSAFE');
      await mkdir(path.dirname(target), { recursive: true });
      await pipeline((await openEntry(entry)) as unknown as NodeJS.ReadableStream, createWriteStream(target, { mode: 0o644 }));
    }
    return true;
  } catch (error) {
    await rm(targetDir, { recursive: true, force: true });
    if (error instanceof AppError) throw error;
    throw new AppError('FILE_UNSAFE');
  } finally {
    zip.close();
  }
}

/**
 * Oyunlar yalnızca GAMES_URL adresinden, statik dosya olarak sunulur; bu adresten API'ye erişilemez (AT-23).
 * CSP "sandbox" sayesinde oyun doğrudan açılsa bile opak origin'de çalışır: çerez, localStorage ve ana site erişimi yoktur.
 */
export function gamesHost(config: Config) {
  const host = new URL(config.GAMES_URL).host;
  const statics = express.static(path.resolve(config.STORAGE_DIR, 'games'), {
    index: false, dotfiles: 'deny', redirect: false, maxAge: '1h',
    setHeaders(res: Response, file: string) {
      const encoding = file.endsWith('.br') ? 'br' : file.endsWith('.gz') ? 'gzip' : null;
      if (encoding) {
        res.setHeader('Content-Encoding', encoding);
        const inner = path.extname(file.slice(0, -3));
        res.setHeader('Content-Type', inner === '.wasm' ? 'application/wasm' : inner === '.js' ? 'text/javascript' : 'application/octet-stream');
      }
    },
  });
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.get('host') !== host) { next(); return; }
    res.set({
      'Content-Security-Policy': `sandbox allow-scripts allow-pointer-lock; default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; form-action 'none'; frame-ancestors ${new URL(config.APP_URL).origin}`,
      'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    });
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.status(405).end(); return; }
    statics(req, res, () => res.status(404).end());
  };
}
