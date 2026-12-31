'use client';
import { BACKGROUND_PATTERNS, contrastRatio, HEADING_FONTS, MIN_CONTRAST, readableOn, ThemeTokens, type ThemeLayout } from '@gj/shared';
import { ArrowDown, ArrowUp, Upload } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { cx } from '@/lib/cx';
import { date, number } from '@/lib/format';
import { useApi, useRefresh } from '@/lib/providers';
import { eventStyle, fileUrl } from '@/lib/theme';
import type { EventPage } from '@/lib/types';
import { Badge, Button, Card, Confirm, FormError, Input, PageHead, Select, Skeleton, toast, useSubmit } from '@/ui';
import { EventView } from '../site/event-view';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';

interface Theme { id: string; version: number; status: 'DRAFT' | 'PUBLISHED' | 'FROZEN' | 'SUPERSEDED'; tokens: ThemeTokens; layout: ThemeLayout; logoFileId: string | null; coverFileId: string | null; publishedAt: string | null }
const COLORS = { bg: 'Zemin', surface: 'Kart', border: 'Çizgi', text: 'Metin', textMuted: 'İkincil metin', accent: 'Ana renk', accent2: 'İkinci renk', accentFg: 'Buton yazısı' } as const;
const FONTS = { 'space-grotesk': 'Space Grotesk', inter: 'Inter', bricolage: 'Bricolage Grotesque', outfit: 'Outfit' }, PATTERNS = { grid: 'Izgara', dots: 'Nokta', scanlines: 'Ekran çizgisi', none: 'Desensiz' }, STATUS = { DRAFT: 'Taslak', PUBLISHED: 'Yayında', FROZEN: 'Donduruldu', SUPERSEDED: 'Eski sürüm' };
const SECTIONS = { program: 'Etkinlik akışı', trainings: 'Kamp programı', eligibility: 'Kimler başvurabilir', people: 'Ekip ve takımlar', games: 'Oyunlar', archive: 'Geçmiş jam’ler', sponsors: 'Destekçiler', faq: 'Sık sorulanlar' };
const CHECKS = [['text', 'bg', 'Metin, zemin üzerinde'], ['text', 'surface', 'Metin, kart üzerinde'], ['textMuted', 'bg', 'İkincil metin, zemin üzerinde'], ['textMuted', 'surface', 'İkincil metin, kart üzerinde'], ['accent', 'bg', 'Ana renk, zemin üzerinde'], ['accent2', 'bg', 'İkinci renk, zemin üzerinde'], ['accentFg', 'accent', 'Buton yazısı']] as const;

function Editor({ theme, themes, reload }: { theme: Theme; themes: Theme[]; reload: () => void }) {
  const event = useEvent(), form = useSubmit(), image = useSubmit();
  const [tokens, setTokens] = useState(theme.tokens), [layout, setLayout] = useState(theme.layout);
  const preview = useApi<EventPage>(`${event.api}/preview`);
  const valid = ThemeTokens.safeParse(tokens).success, dirty = JSON.stringify([tokens, layout]) !== JSON.stringify([theme.tokens, theme.layout]);
  const save = () => form.run(() => api(`${event.api}/themes/draft`, { method: 'PUT', body: { tokens, layout } })).then((ok) => { if (ok) { toast('Taslak kaydedildi, yayındaki sayfa değişmedi'); reload(); } });
  const move = (i: number, by: number) => { const next = [...layout.sections]; [next[i], next[i + by]] = [next[i + by]!, next[i]!]; setLayout({ ...layout, sections: next }); };
  const send = (slot: 'logo' | 'cover', file?: File) => { if (!file) return; const body = new FormData(); body.set('file', file); void image.run(() => api(`${event.api}/themes/draft/${slot}`, { body })).then((ok) => { if (ok) { toast('Görsel taslağa eklendi'); reload(); } }); };
  return (
    <>
      <PageHead title="Görsel tema" text="Değişiklikler taslakta birikir. Yayınladığında yeni sürüm açılır; eski sürümler ve arşiv etkilenmez." actions={!event.archived && <><Button variant="secondary" pending={form.pending} disabled={!valid || !dirty} onClick={() => void save()}>Taslağı kaydet</Button>{theme.status === 'DRAFT' && event.status !== 'DRAFT' && <Confirm title="Tema yayınlansın mı?" text="Etkinlik sayfası hemen yeni görünüme geçer." action="Yayınla" done="Yeni tema yayında" onConfirm={async () => { await api(`${event.api}/themes/publish`, { method: 'POST' }); reload(); }} trigger={(o) => <Button disabled={dirty} title={dirty ? 'Önce taslağı kaydet' : undefined} onClick={o}>Yayınla</Button>} />}</>} />
      <FormError>{form.error && [form.error, ...Object.values(form.fields)].join(' ')}</FormError>
      <div className="grid items-start gap-5 xl:grid-cols-[360px_1fr]">
        <fieldset disabled={event.archived} className="space-y-5">
          <Card title="Renkler"><div className="grid grid-cols-2 gap-3">{(Object.entries(COLORS) as [keyof typeof COLORS, string][]).map(([key, label]) => <label key={key} className="flex items-center gap-2.5 text-sm"><input type="color" value={tokens[key]} onChange={(e) => setTokens({ ...tokens, [key]: e.target.value.toUpperCase(), ...(key === 'accent' && { accentFg: readableOn(e.target.value) }) })} className="size-11 shrink-0 cursor-pointer rounded-[10px] border border-input bg-surface p-1" /><span>{label}<span className="block text-xs text-muted">{tokens[key]}</span></span></label>)}</div>
            <ul className="mt-5 space-y-1.5 border-t pt-4 text-[13px]" aria-label="Okunabilirlik denetimi">{CHECKS.map(([a, b, label]) => { const ratio = contrastRatio(tokens[a], tokens[b]), ok = ratio >= MIN_CONTRAST; return <li key={label} className={cx('flex justify-between', !ok && 'font-bold text-danger')}><span>{label}</span><span className="tabular">{number(ratio)}:1 {ok ? '' : `(en az ${number(MIN_CONTRAST)})`}</span></li>; })}</ul></Card>
          <Card title="Yazı ve desen"><div className="space-y-4"><Input label="Slogan" maxLength={120} value={layout.tagline} onChange={(e) => setLayout({ ...layout, tagline: e.target.value })} /><Select label="Başlık yazı tipi" value={tokens.headingFont} onChange={(e) => setTokens({ ...tokens, headingFont: e.target.value as ThemeTokens['headingFont'] })} options={HEADING_FONTS.map((f) => ({ value: f, label: FONTS[f] }))} /><Select label="Zemin deseni" value={tokens.pattern} onChange={(e) => setTokens({ ...tokens, pattern: e.target.value as ThemeTokens['pattern'] })} options={BACKGROUND_PATTERNS.map((p) => ({ value: p, label: PATTERNS[p] }))} /></div></Card>
          <Card title="Kapak ve logo"><div className="space-y-3">{theme.coverFileId && <img src={fileUrl(theme.coverFileId, true)} alt="Kapak görseli" className="pixelated aspect-video w-full rounded-xl border object-cover" />}{!event.archived && <div className="flex gap-2.5">{(['cover', 'logo'] as const).map((slot) => <label key={slot} className="relative inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-input text-sm font-semibold hover:bg-surface-2 has-focus-visible:outline-2"><Upload className="size-4" aria-hidden />{slot === 'cover' ? 'Kapak' : 'Logo'}<input type="file" accept="image/png,image/jpeg,image/webp" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => send(slot, e.target.files?.[0])} /></label>)}</div>}<FormError>{image.error}</FormError></div></Card>
          <Card title="Sayfa bölümleri"><ol className="space-y-1.5">{layout.sections.map((s, i) => <li key={s.key} className="flex items-center gap-1 rounded-lg border px-2"><label className="flex min-h-11 flex-1 items-center gap-2.5 text-sm"><input type="checkbox" checked={s.visible} onChange={(e) => setLayout({ ...layout, sections: layout.sections.map((x) => (x.key === s.key ? { ...x, visible: e.target.checked } : x)) })} className="size-4.5" />{SECTIONS[s.key]}</label><Button size="sm" variant="ghost" aria-label={`${SECTIONS[s.key]} yukarı`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button><Button size="sm" variant="ghost" aria-label={`${SECTIONS[s.key]} aşağı`} disabled={i === layout.sections.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button></li>)}</ol></Card>
        </fieldset>
        <div className="min-w-0 space-y-5 xl:sticky xl:top-20"><section aria-label="Ön izleme" className="overflow-hidden rounded-2xl border"><p className="flex items-center justify-between border-b bg-surface px-4 py-2.5 text-sm"><strong>Canlı ön izleme</strong><span className="text-muted">Yalnızca sen görüyorsun</span></p>{preview.data ? <div inert className="h-[70dvh] overflow-auto" style={eventStyle(tokens)}><div style={{ width: 1240, zoom: 0.64 }}><EventView page={{ ...preview.data, theme: { ...preview.data.theme, tokens, layout, coverFileId: theme.coverFileId } }} /></div></div> : <div className="p-5"><Skeleton rows={5} /></div>}</section>
          <Card title="Sürümler"><ul className="space-y-2 text-sm">{themes.map((t) => <li key={t.id} className="flex items-center gap-3"><span aria-hidden className="flex">{[t.tokens.bg, t.tokens.surface, t.tokens.accent, t.tokens.accent2].map((c, i) => <span key={i} className="size-5 border first:rounded-l last:rounded-r" style={{ backgroundColor: c }} />)}</span><span className="flex-1">Sürüm {t.version}{t.publishedAt && ` · ${date(t.publishedAt)}`}</span><Badge tone={t.status === 'PUBLISHED' ? 'good' : t.status === 'DRAFT' ? 'care' : 'calm'}>{STATUS[t.status]}</Badge></li>)}</ul></Card></div>
      </div>
    </>
  );
}
export function ThemePage() {
  const event = useEvent(), refresh = useRefresh();
  return <Load<Theme[]> path={`${event.api}/themes`} rows={8}>{(themes) => { const current = themes.find((t) => t.status === 'DRAFT') ?? themes.find((t) => t.status === 'PUBLISHED' || t.status === 'FROZEN')!; return <Editor key={current.id} theme={current} themes={themes} reload={() => { void refresh(`${event.api}/themes`, `${event.api}/preview`); }} />; }}</Load>;
}
