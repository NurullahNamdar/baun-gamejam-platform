'use client';
import { LABELS } from '@gj/shared';
import { Check, FileText, PartyPopper } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { cx } from '@/lib/cx';
import { dateTime, fileSize } from '@/lib/format';
import { useRefresh } from '@/lib/providers';
import type { ApplicationForm } from '@/lib/types';
import { Button, ButtonAnchor, Card, Confirm, Dialog, PageHead, toast } from '@/ui';
import { ApplyForm, type ApplicationValues } from '../apply/form';
import { useMe } from './context';
import { Load } from './query';
import { ApplicationBadge } from './status';

type Detail = ApplicationValues & { id: string; status: keyof typeof LABELS.application; submittedAt: string; updatedAt: string; form: ApplicationForm; transcript: { name: string; sizeBytes: number } | null; invitation: { status: string; expiresAt: string } | null; category: 'PROGRAMMER' | 'DESIGNER' };

function Steps({ d }: { d: Detail }) {
  const decided = !['SUBMITTED', 'WITHDRAWN'].includes(d.status);
  const steps = [['Başvuru alındı', dateTime(d.submittedAt), true], ['Değerlendirme', decided ? 'Tamamlandı' : 'Organizatörler inceliyor', decided], ['Sonuç', decided ? LABELS.application[d.status] : 'E-posta ve bildirimle duyurulur', decided], ['Katılım onayı', d.status === 'CONFIRMED' ? 'Katılımını onayladın' : d.status === 'DECLINED' ? 'Katılmıyorsun' : 'Kabul edilirsen onayın istenir', d.status === 'CONFIRMED']] as const;
  return <ol className="space-y-0">{steps.map(([title, text, done], i) => <li key={title} className="relative flex gap-4 pb-6 last:pb-0">{i < steps.length - 1 && <span aria-hidden className={cx('absolute top-8 left-[15px] h-[calc(100%-2rem)] w-0.5', done ? 'bg-link' : 'bg-border')} />}<span aria-hidden className={cx('grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold', done ? 'bg-link text-surface' : 'border-2 border-input text-muted')}>{done ? <Check className="size-4" /> : i + 1}</span><span><span className="block font-semibold">{title}</span><span className="text-sm text-muted">{text}</span></span></li>)}</ol>;
}

export function MyApplication({ id, isNew }: { id: string; isNew: boolean }) {
  const [edit, setEdit] = useState(false);
  const me = useMe();
  const refresh = useRefresh();
  const router = useRouter();
  const reload = () => refresh(`/me/applications`);
  return (
    <Load<Detail> path={`/me/applications/${id}`} rows={6}>{(d) => {
      const editable = d.status === 'SUBMITTED' && d.form.isOpen, invited = d.invitation?.status === 'SENT';
      return (
        <>
          <PageHead crumb="Başvurularım" title={d.form.event.name} actions={<ApplicationBadge status={d.status} />} />
          {isNew && d.status === 'SUBMITTED' && <p role="status" className="flex items-center gap-3 rounded-xl bg-[var(--good-bg)] px-4 py-3.5 font-semibold text-[var(--good-fg)]"><PartyPopper className="size-5 shrink-0" aria-hidden />Başvurun alındı. Süre bitene kadar bu sayfadan güncelleyebilirsin.</p>}
          {invited && <Card title="Kabul edildin, tebrikler!" className="border-2 border-link"><p className="mb-4 text-muted">{LABELS.category[d.category]} olarak yerin ayrıldı. {dateTime(d.invitation!.expiresAt)} saatine kadar yanıt vermezsen yer sıradaki yedek adaya geçer.</p><div className="flex flex-wrap gap-2.5">
            <Confirm title="Katılımını onaylıyor musun?" text="Onayladığında kamp ve Jam günleri için yerin kesinleşir." action="Katılıyorum" onConfirm={async () => { await api(`/me/applications/${id}/respond`, { body: { accept: true } }); toast('Yerin kesinleşti'); await reload(); router.refresh(); }} trigger={(open) => <Button onClick={open}>Katılıyorum</Button>} />
            <Confirm tone="danger" title="Katılmaktan vazgeçiyor musun?" text="Yerin yedek listedeki sıradaki adaya verilir. Bu işlem geri alınamaz." action="Katılmıyorum" onConfirm={async () => { await api(`/me/applications/${id}/respond`, { body: { accept: false } }); await reload(); }} trigger={(open) => <Button variant="secondary" onClick={open}>Katılmıyorum</Button>} /></div></Card>}
          <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.4fr]">
            <Card title="Durum"><Steps d={d} /></Card>
            <Card title="Başvuru bilgilerin" actions={editable && <><Button variant="secondary" onClick={() => setEdit(true)}>Düzenle</Button><Confirm tone="danger" title="Başvurunu geri çekiyor musun?" text="Geri çekilen başvuru değerlendirilmez ve bu etkinliğe yeniden başvuramazsın." action="Geri çek" done="Başvuru geri çekildi" onConfirm={async () => { await api(`/me/applications/${id}/withdraw`, { method: 'POST' }); await reload(); }} trigger={(open) => <Button variant="ghost" onClick={open}>Geri çek</Button>} /></>}>
              <dl className="divide-y border-y text-sm">{[['Ad soyad', d.fullName], ['Öğrenci numarası', d.studentNo], ['Bölüm', d.form.departments.find((x) => x.id === d.departmentId)?.name], ['Sınıf', `${d.classYear}. sınıf`], ['Not ortalaması', Number(d.gpa).toLocaleString('tr-TR', { minimumFractionDigits: 2 })], ['Kategori', LABELS.category[d.category]], ['Telefon', d.phone], ['GitHub', d.githubUsername], ['Portfolyo', d.portfolioUrl], ...d.form.fields.map((f) => [f.label, Array.isArray(d.answers[f.key]) ? (d.answers[f.key] as string[]).join(', ') : d.answers[f.key]])].filter(([, x]) => x !== undefined && x !== null && x !== '').map(([k, x]) => <div key={String(k)} className="grid gap-1 py-2.5 sm:grid-cols-[180px_1fr]"><dt className="text-muted">{k}</dt><dd className="min-w-0 font-medium break-words">{String(x)}</dd></div>)}</dl>
              {d.transcript && <ButtonAnchor href={`/api/v1/me/applications/${id}/transcript`} className="mt-4 max-w-full"><FileText className="size-4 shrink-0" aria-hidden /><span className="truncate">{d.transcript.name}</span><span className="font-normal text-muted">{fileSize(d.transcript.sizeBytes)}</span></ButtonAnchor>}
            </Card>
          </div>
          <Dialog wide open={edit} onClose={() => setEdit(false)} title="Başvurunu güncelle"><ApplyForm form={d.form} csrf={me.csrfToken} path={`/me/applications/${id}`} method="PUT" submitLabel="Değişiklikleri kaydet" onDone={() => { setEdit(false); toast('Başvurun güncellendi'); void reload(); }} initial={{ fullName: d.fullName, studentNo: d.studentNo, phone: d.phone, departmentId: d.departmentId, classYear: d.classYear, gpa: d.gpa, category: d.category, githubUsername: d.githubUsername, portfolioUrl: d.portfolioUrl, answers: d.answers }} /></Dialog>
        </>
      );
    }}</Load>
  );
}
