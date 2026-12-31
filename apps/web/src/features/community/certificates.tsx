'use client';
import { LABELS } from '@gj/shared';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useRefresh } from '@/lib/providers';
import { Badge, Button, ButtonAnchor, ButtonLink, Card, Check, Confirm, Empty, FormError, Input, PageHead, Table, Tabs, Textarea, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';

type Type = keyof typeof LABELS.certificate;
interface Template { type: Type; title: string; body: string; signatory: string; minAttendance: number | null; requireFinalBuild: boolean }
interface Cert { id: string; serialNo: string; type: Type; status: 'VALID' | 'REVOKED'; snapshot: { name: string }; issuedAt: string; revokeReason: string | null; verifyCode: string }

function TemplateForm({ initial }: { initial: Template[] }) {
  const event = useEvent(), form = useSubmit();
  const [rows, setRows] = useState(initial);
  const set = (i: number, patch: Partial<Template>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void form.run(() => api(`${event.api}/certificate-templates`, { method: 'PUT', body: { templates: rows.map(({ type, title, body, signatory, minAttendance, requireFinalBuild }) => ({ type, title, body, signatory, minAttendance, requireFinalBuild })) } })).then((ok) => { if (ok) toast('Şablonlar kaydedildi'); }); }}><div className="grid gap-5 xl:grid-cols-2">{rows.map((t, i) => <Card key={t.type} title={LABELS.certificate[t.type]}><fieldset disabled={event.archived} className="space-y-4"><Input label="Başlık" required value={t.title} onChange={(e) => set(i, { title: e.target.value })} /><Textarea label="Metin" required rows={3} value={t.body} onChange={(e) => set(i, { body: e.target.value })} hint={`Değişkenler: {{ad}}, {{etkinlik}}, {{tarih}}${t.type === 'AWARD' ? ', {{oyun}}, {{odul}}' : ''}`} /><Input label="İmza" value={t.signatory} onChange={(e) => set(i, { signatory: e.target.value })} />{t.type === 'PARTICIPANT' && <><Input label="En az devam (%)" type="number" min={0} max={100} value={t.minAttendance ?? ''} onChange={(e) => set(i, { minAttendance: e.target.value === '' ? null : Number(e.target.value) })} hint="Boş bırakılırsa devam aranmaz." /><Check label="Takımı oyun teslim etmiş olmalı" checked={t.requireFinalBuild} onChange={(e) => set(i, { requireFinalBuild: e.target.checked })} /></>}</fieldset></Card>)}</div><FormError>{form.error}</FormError>{!event.archived && <Button type="submit" pending={form.pending}>Şablonları kaydet</Button>}</form>;
}

export function CertificatesPage() {
  const event = useEvent(), refresh = useRefresh(), issue = useSubmit();
  const [tab, setTab] = useState<'list' | 'templates'>('list');
  return (
    <>
      <PageHead title="Belgeler" text="Koşulu sağlayan herkese tek seferde belge tanımlanır. Tekrar çalıştırmak yalnızca eksikleri ekler." actions={!event.archived && <Button pending={issue.pending} onClick={() => { let n = 0; void issue.run(async () => { const r = await api<Record<string, number>>(`${event.api}/certificates/issue`, { method: 'POST' }); n = Object.values(r).reduce((a, b) => a + b, 0); }).then((ok) => { if (ok) { toast(n ? `${n} yeni belge tanımlandı` : 'Koşulu sağlayan yeni kişi yok'); void refresh(`${event.api}/certificates`); } }); }}>Belgeleri tanımla</Button>} />
      <FormError>{issue.error}</FormError><Tabs label="Bölüm" value={tab} onChange={setTab} items={[{ value: 'list', label: 'Verilen belgeler' }, { value: 'templates', label: 'Şablon ve koşullar' }]} />
      {tab === 'templates' ? <Load<Template[]> path={`${event.api}/certificate-templates`}>{(t) => <TemplateForm initial={t} />}</Load> : <Load<Cert[]> path={`${event.api}/certificates`}>{(list) => <Card flush>{list.length ? <Table label="Belgeler" head={['Belge no', 'Ad', 'Tür', 'Tarih', 'Durum', '']}>{list.map((c) => <tr key={c.id}><td className="tabular">{c.serialNo}</td><td className="font-semibold">{c.snapshot.name}</td><td>{LABELS.certificate[c.type]}</td><td>{date(c.issuedAt)}</td><td><Badge tone={c.status === 'VALID' ? 'good' : 'bad'}>{c.status === 'VALID' ? 'Geçerli' : 'İptal'}</Badge>{c.revokeReason && <span className="block text-xs text-muted">{c.revokeReason}</span>}</td><td><span className="flex justify-end gap-2"><ButtonLink size="sm" variant="ghost" href={`/dogrula/${c.verifyCode}`}>Doğrula</ButtonLink>{c.status === 'VALID' && <><ButtonAnchor size="sm" href={`/api/v1/certificates/${c.id}/pdf`}>PDF</ButtonAnchor><Confirm tone="danger" reason="İptal gerekçesi" title="Belge iptal edilsin mi?" text={`${c.snapshot.name} · ${c.serialNo}. Doğrulama sayfası belgeyi geçersiz gösterir. Bu işlem geri alınamaz.`} action="Belgeyi iptal et" done="Belge iptal edildi" onConfirm={async (reason) => { await api(`${event.api}/certificates/${c.id}/revoke`, { body: { reason } }); await refresh(`${event.api}/certificates`); }} trigger={(o) => <Button size="sm" variant="ghost" onClick={o}>İptal et</Button>} /></>}</span></td></tr>)}</Table> : <Empty title="Henüz belge verilmedi">Etkinlik tamamlandığında “Belgeleri tanımla” ile başlayabilirsin.</Empty>}</Card>}</Load>}
    </>
  );
}
