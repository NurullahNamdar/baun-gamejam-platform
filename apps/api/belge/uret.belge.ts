import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { expect, it } from 'vitest';
import { ACCESS, RATE, type Access } from '../dist/common/http.js';
import * as applications from '../dist/db/schema/applications.js';
import * as community from '../dist/db/schema/community.js';
import * as core from '../dist/db/schema/core.js';
import * as jam from '../dist/db/schema/jam.js';
import * as trainings from '../dist/db/schema/trainings.js';
import { Harness } from '../test/harness.js';
import { GROUPS, ROUTES } from './aciklamalar.js';

/** pnpm --filter @gj/api belge → veri modeli ve API belgelerinin otomatik bölümlerini çalışan koddan üretir. */
const DOCS = path.join(import.meta.dirname, '../../../docs');
function fill(file: string, content: string) {
  const target = path.join(DOCS, file); const text = readFileSync(target, 'utf8');
  const [start, end] = ['<!-- otomatik:başla -->', '<!-- otomatik:bitir -->']; const [a, b] = [text.indexOf(start), text.indexOf(end)];
  if (a < 0 || b < a) throw new Error(`${file}: işaretler bulunamadı`);
  writeFileSync(target, `${text.slice(0, a + start.length)}\n\n${content.trim()}\n\n${text.slice(b)}`);
}
const DOMAINS: [string, object, RegExp?][] = [
  ['Kimlik, etkinlik ve altyapı', core], ['Başvuru, seçim ve davet', applications], ['Eğitim, yoklama ve hakediş', trainings],
  ['Yaratıcı girdi, takım, Jam ve oyun', jam, /^(?!jury|award|public_votes)/], ['Jüri, ödül ve oylama', jam, /^(jury|award|public_votes)/], ['Duyuru, medya, belge ve organizasyon', community],
];

it('belgeleri üretir', async () => {
  const h = await new Harness().start();
  try {
    type Row = Record<string, string>;
    const query = async (q: ReturnType<typeof sql>) => (await h.db.execute(q)).rows as Row[];
    const columns = await query(sql`select c.relname as tbl, a.attname as col, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull::text as nn
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped order by c.relname, a.attnum`);
    const constraints = await query(sql`select conrelid::regclass::text as tbl, confrelid::regclass::text as ref, contype::text as kind, conname as name, pg_get_constraintdef(oid) as def,
      (select string_agg(attname, ',') from pg_attribute where attrelid = conrelid and attnum = any(conkey)) as cols from pg_constraint where connamespace = 'public'::regnamespace order by 1, 3, 4`);
    const indexes = await query(sql`select tablename as tbl, indexdef as def from pg_indexes where schemaname = 'public' and indexname not in (select conname from pg_constraint) order by tablename, indexname`);
    const triggers = await query(sql`select tgrelid::regclass::text as tbl, tgname as name from pg_trigger where not tgisinternal order by 1, 2`);
    const short = (def: string) => def.replace(/^CREATE (UNIQUE )?INDEX \S+ ON public\.\S+ USING btree /, '$1').replace(/^UNIQUE \(/, 'UNIQUE (').replaceAll('public.', '');
    const type = (t: string) => t.replace('timestamp with time zone', 'timestamptz').replace('character varying', 'varchar');
    const seen = new Set<string>(); const parts: string[] = [];
    DOMAINS.forEach(([title, module, only], i) => {
      const tables = Object.values(module).filter((v) => is(v, PgTable)).map((t) => getTableName(t as PgTable)).filter((t) => !only || only.test(t));
      const lines = ['```mermaid', 'erDiagram'];
      for (const t of tables) for (const c of constraints.filter((x) => x.tbl === t && x.kind === 'f' && tables.includes(x.ref!))) {
        const required = columns.find((x) => x.tbl === t && x.col === c.cols)?.nn === 'true';
        lines.push(`  ${c.ref} ${required ? '||' : '|o'}--o{ ${t} : "${c.cols}"`);
      }
      for (const t of tables) {
        seen.add(t);
        const keys = (kind: string) => new Set(constraints.filter((c) => c.tbl === t && c.kind === kind).flatMap((c) => c.cols!.split(',')));
        const [pk, fk] = [keys('p'), keys('f')];
        lines.push(`  ${t} {`, ...columns.filter((c) => c.tbl === t && (pk.has(c.col!) || fk.has(c.col!) || /^(status|email|slug|student_no|serial_no|amount_kurus|kind|role|category)$/.test(c.col!)))
          .map((c) => `    ${type(c.type!).replace(/[^\w]+/g, '_')} ${c.col}${pk.has(c.col!) ? ' PK' : fk.has(c.col!) ? ' FK' : ''}`), '  }');
      }
      lines.push('```');
      const rows = tables.map((t) => {
        const cols = columns.filter((c) => c.tbl === t).map((c) => `\`${c.col}\` ${type(c.type!)}${c.nn === 'true' ? '' : '?'}`).join(', ');
        const outside = constraints.filter((c) => c.tbl === t && c.kind === 'f' && !tables.includes(c.ref!)).map((c) => `${c.cols} → ${c.ref}`);
        const rules = [...constraints.filter((c) => c.tbl === t && ['u', 'c', 'x'].includes(c.kind!)).map((c) => short(c.def!)), ...indexes.filter((x) => x.tbl === t && x.def!.includes('UNIQUE')).map((x) => short(x.def!)), ...triggers.filter((x) => x.tbl === t).map((x) => `tetikleyici ${x.name}`)];
        const plain = indexes.filter((x) => x.tbl === t && !x.def!.includes('UNIQUE')).map((x) => short(x.def!));
        return `#### ${t}\n${cols}${rules.length ? `\n\n- Kurallar: ${rules.map((r) => `\`${r}\``).join(' · ')}` : ''}${plain.length ? `${rules.length ? '' : '\n'}\n- İndeksler: ${plain.map((r) => `\`${r}\``).join(' · ')}` : ''}${outside.length ? `${rules.length + plain.length ? '' : '\n'}\n- Diğer alanlara bağlar: ${outside.join(', ')}` : ''}`;
      });
      parts.push(`### 3.${i + 1} ${title}\n\n${lines.join('\n')}\n\n<details><summary>Tablolar (${tables.length})</summary>\n\n${rows.join('\n\n')}\n\n</details>`);
    });
    const all = new Set(columns.map((c) => c.tbl!));
    expect([...all].filter((t) => !seen.has(t))).toEqual([]);
    const count = (k: string) => constraints.filter((c) => c.kind === k).length;
    fill('02-veri-modeli.md', `Şemada **${all.size} tablo**, ${count('f')} yabancı anahtar, ${count('u') + indexes.filter((x) => x.def!.includes('UNIQUE')).length} tekillik kuralı, ${count('c')} CHECK, ${count('x')} EXCLUDE kısıtı, ${indexes.filter((x) => !x.def!.includes('UNIQUE')).length} ek indeks ve ${triggers.length} tetikleyici vardır. Sütun türünün sonundaki \`?\` boş bırakılabildiğini gösterir.\n\n${parts.join('\n\n')}`);

    const groups = new Map<string, string[]>(); const missing: string[] = []; let total = 0;
    for (const module of h.app.get(ModulesContainer).values()) for (const { metatype } of module.controllers.values()) {
      if (!metatype) continue;
      const prefix = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
      for (const key of Object.getOwnPropertyNames(metatype.prototype)) {
        const handler = (metatype.prototype as Record<string, object>)[key]!;
        const route = key === 'constructor' ? undefined : Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
        if (route === undefined) continue;
        const access = (Reflect.getMetadata(ACCESS, handler) ?? { kind: 'user' }) as Access; const rate = Reflect.getMetadata(RATE, handler) as { max: number; seconds: number } | undefined;
        const id = `${metatype.name.replace('Controller', '')}.${key}`; if (!ROUTES[id]) missing.push(id);
        const who = access.kind === 'public' ? 'herkese açık' : access.kind === 'user' ? 'oturum' : access.kind === 'global' ? `sistem: \`${access.permission}\`` : access.anyOf.map((p) => `\`${p}\``).join(' veya ');
        const group = GROUPS[metatype.name] ?? missing.push(metatype.name) + ''; total++;
        groups.set(group, [...(groups.get(group) ?? []), `| ${RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)]} | \`${`/${prefix}/${route}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1')}\` | ${ROUTES[id]} | ${who} | ${rate ? `${rate.max} / ${rate.seconds >= 60 ? `${rate.seconds / 60} dk` : `${rate.seconds} sn`}` : ''} |`]);
      }
    }
    expect(missing).toEqual([]);
    const ordered = Object.values(GROUPS).filter((g) => groups.has(g));
    fill('06-api.md', `Toplam **${total} uç nokta**.\n\n${ordered.map((g) => `### ${g}\n\n| Yöntem | Yol | İşlev | Erişim | Özel sınır |\n|---|---|---|---|---|\n${groups.get(g)!.join('\n')}`).join('\n\n')}`);
  } finally { await h.stop(); }
});
