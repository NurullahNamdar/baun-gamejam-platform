'use client';
import { LABELS, type EventRole } from '@gj/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useApi, useRefresh } from '@/lib/providers';
import type { Paged } from '@/lib/types';
import { Badge, Button, Card, Check, Confirm, Dialog, Empty, Failure, FormError, Input, PageHead, Pager, Select, Skeleton, Table, Textarea, toast, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';

interface Member { id: string; userId: string; fullName: string; email: string; role: EventRole; activated: boolean; showOnSite: boolean; publicTitle: string | null; publicBio: string | null }

export function MembersPage() {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const [edit, setEdit] = useState<Member | 'new' | null>(null);
  const reload = () => { void refresh(`${event.api}/members`); };
  const m = edit === 'new' ? null : edit;
  return (
    <>
      <PageHead title="Ekip ve roller" text="Bir kişi aynı etkinlikte birden fazla rol alabilir. Roller yalnızca bu etkinlikte geçerlidir." actions={!event.archived && <Button onClick={() => setEdit('new')}><Plus className="size-4" aria-hidden />Kişi ekle</Button>} />
      <Load<Member[]> path={`${event.api}/members`} rows={7}>{(list) => <>{(['ORGANIZER', 'INSTRUCTOR', 'ASSISTANT', 'JURY', 'PARTICIPANT'] as EventRole[]).map((role) => { const people = list.filter((x) => x.role === role); return people.length > 0 && <Card key={role} title={`${LABELS.role[role]} (${people.length})`} flush><Table label={LABELS.role[role]} head={['Kişi', 'E-posta', 'Hesap', 'Sayfada', '']}>{people.map((x) => <tr key={x.id}><td className="font-semibold">{x.fullName}{x.publicTitle && <span className="block text-xs font-normal text-muted">{x.publicTitle}</span>}</td><td>{x.email}</td><td><Badge tone={x.activated ? 'good' : 'care'}>{x.activated ? 'Etkin' : role === 'PARTICIPANT' ? 'Kodla giriş' : 'Etkinleştirmedi'}</Badge></td><td>{x.showOnSite ? 'Görünür' : 'Gizli'}</td><td>{!event.archived && role !== 'PARTICIPANT' && <span className="flex justify-end gap-2"><Button size="sm" variant="secondary" onClick={() => setEdit(x)}>Düzenle</Button><Confirm tone="danger" title={`${x.fullName} ekipten çıkarılsın mı?`} text={`${LABELS.role[role]} rolü hemen sona erer; geçmiş kayıtları korunur.`} action="Rolü kaldır" done="Rol kaldırıldı" onConfirm={async () => { await api(`${event.api}/members/${x.id}`, { method: 'DELETE' }); reload(); }} trigger={(o) => <Button size="sm" variant="ghost" onClick={o}>Çıkar</Button>} /></span>}</td></tr>)}</Table></Card>; })}</>}</Load>
      <Dialog open={edit !== null} onClose={() => setEdit(null)} title={m ? m.fullName : 'Ekibe kişi ekle'}>{edit !== null && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const open = { showOnSite: f.get('showOnSite') === 'on', publicTitle: f.get('publicTitle'), publicBio: f.get('publicBio') }; void form.run(() => (m ? api(`${event.api}/members/${m.id}`, { method: 'PATCH', body: open }) : api(`${event.api}/members`, { body: { email: f.get('email'), fullName: f.get('fullName'), role: f.get('role'), ...open } }))).then((ok) => { if (ok) { toast(m ? 'Kaydedildi' : 'Kişi eklendi'); setEdit(null); reload(); } }); }}>{!m && <><Input label="Ad soyad" name="fullName" required minLength={3} error={form.fields.fullName} /><Input label="E-posta" name="email" type="email" required error={form.fields.email} hint="Hesabı yoksa etkinleştirme bağlantısı gönderilir." /><Select label="Rol" name="role" options={(['INSTRUCTOR', 'ASSISTANT', 'JURY', 'ORGANIZER'] as const).map((r) => ({ value: r, label: LABELS.role[r] }))} /></>}<Check label="Etkinlik sayfasında göster" name="showOnSite" defaultChecked={m?.showOnSite ?? true} /><Input label="Görünen unvan" name="publicTitle" maxLength={80} defaultValue={m?.publicTitle ?? ''} /><Textarea label="Kısa tanıtım" name="publicBio" rows={3} maxLength={400} defaultValue={m?.publicBio ?? ''} /><FormError>{form.error}</FormError><Button type="submit" pending={form.pending}>{m ? 'Kaydet' : 'Ekle'}</Button></form>}</Dialog>
    </>
  );
}

const ACTIONS: Record<string, string> = {
  'event.created': 'Etkinlik oluşturuldu', 'event.published': 'Etkinlik yayınlandı', 'event.archived': 'Etkinlik arşivlendi', 'event.settings_changed': 'Kurallar değişti', 'event.phases_changed': 'Tarihler değişti', 'quota.changed': 'Kontenjan değişti', 'theme.published': 'Tema yayınlandı', 'membership.granted': 'Rol verildi', 'membership.revoked': 'Rol kaldırıldı', 'auth.login_failed': 'Başarısız giriş', 'auth.password_changed': 'Parola değişti',
  'selection.run': 'Seçim listesi oluşturuldu', 'selection.manual': 'Elle seçim kararı', 'selection.announced': 'Sonuçlar gönderildi', 'invitation.accepted': 'Davet onaylandı', 'invitation.declined': 'Davet reddedildi', 'invitation.expired': 'Davetin süresi doldu', 'invitation.waitlist_invited': 'Yedek davet edildi', 'transcript.viewed': 'Transkript açıldı', 'application.withdrawn': 'Başvuru geri çekildi',
  'training.cancelled': 'Oturum iptal edildi', 'duration.approved': 'Eğitim süresi onaylandı', 'tariff.changed': 'Tarife değişti', 'payout.approved': 'Hakediş onaylandı', 'payout.paid': 'Hakediş ödendi', 'payout.adjusted': 'Hakediş düzeltildi', 'teams.committed': 'Takımlar oluşturuldu', 'team.member_assigned': 'Takım değişikliği', 'team.member_removed': 'Takımdan çıkarma', 'participant.removed': 'Katılımcı ayrıldı',
  'jam.theme_set': 'Yarışma teması belirlendi', 'jam.extended': 'Süre uzatıldı', 'game.finalized': 'Sürüm kesinleşti', 'game.auto_finalized': 'Sürüm kendiliğinden kesinleşti', 'game.published': 'Oyun yayınlandı', 'game.unpublished': 'Oyun yayından kalktı', 'jury_criteria.changed': 'Jüri kriterleri değişti', 'jury.submitted': 'Jüri değerlendirmesi gönderildi', 'results.computed': 'Ödüller hesaplandı', 'award.assigned': 'Ödül atandı',
  'certificates.issued': 'Belgeler tanımlandı', 'certificate.revoked': 'Belge iptal edildi', 'budget.added': 'Bütçe kaydı eklendi', 'budget.removed': 'Bütçe kaydı silindi', 'media.moderated': 'İçerik denetlendi', 'user.created': 'Hesap açıldı', 'user.activated': 'Hesap etkinleştirildi', 'user.deactivated': 'Hesap kapatıldı', 'review_criteria.changed': 'Değerlendirme kriterleri değişti', 'form_fields.changed': 'Başvuru soruları değişti',
};
interface Log { id: string; action: string; entityType: string; detail: Record<string, unknown> | null; createdAt: string; actor: string | null; event?: string | null }

export function AuditTable({ path }: { path: string }) {
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useApi<Paged<Log>>(`${path}?page=${page}&pageSize=30`);
  if (error) return <Failure error={error} onRetry={() => void refetch()} />;
  if (!data) return <Skeleton rows={8} />;
  return <Card flush>{data.items.length ? <Table label="İşlem geçmişi" head={['Zaman', 'İşlem', 'Kim', 'Ayrıntı']}>{data.items.map((l) => <tr key={l.id}><td className="tabular">{dateTime(l.createdAt)}</td><td className="font-semibold">{ACTIONS[l.action] ?? l.action}</td><td>{l.actor ?? 'Sistem'}</td><td className="max-w-md text-[13px] break-words whitespace-normal text-muted">{l.detail ? Object.entries(l.detail).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k}: ${String(v)}`).join(' · ') : '–'}</td></tr>)}</Table> : <Empty title="Kayıt yok" />}<Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></Card>;
}
export function AuditPage() { const event = useEvent(); return <><PageHead title="İşlem geçmişi" text="Kritik işlemler kim tarafından ve ne zaman yapıldıysa buraya yazılır; kayıtlar değiştirilemez." /><AuditTable path={`${event.api}/audit`} /></>; }
