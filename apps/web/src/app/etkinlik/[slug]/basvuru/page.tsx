import type { Metadata } from 'next';
import { ApplyStart } from '@/features/apply/start';
import { CodeForm, type DemoAccount } from '@/features/auth/forms';
import { SiteFrame } from '@/features/site/frame';
import { dateTime } from '@/lib/format';
import { currentUser, serverApi } from '@/lib/server';
import type { ApplicationForm, EventPage } from '@/lib/types';
import { ButtonLink } from '@/ui';

export const metadata: Metadata = { title: 'Başvuru' };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const slug = encodeURIComponent((await params).slug);
  const [page, form, user, demo] = await Promise.all([serverApi<EventPage>(`/public/events/${slug}`), serverApi<ApplicationForm>(`/public/events/${slug}/form`), currentUser(), serverApi<DemoAccount[]>('/auth/demo')]);
  const allowed = user && form.allowedEmailDomains.some((d) => user.email.endsWith(`@${d}`));
  return (
    <SiteFrame tokens={page.theme.tokens} nav={[{ href: `/etkinlik/${page.event.slug}`, label: page.event.name }]}>
      <div className="mx-auto max-w-3xl">
        <h1 className="text-4xl font-bold sm:text-5xl">Başvuru</h1>
        <p className="mt-3 mb-8 text-lg text-muted">{page.event.name}{form.phase && ` · Son başvuru ${dateTime(form.phase.endsAt)}`}</p>
        <div className="rounded-[20px] border bg-surface p-5 sm:p-8">
          {!form.isOpen ? <div className="space-y-4"><p className="text-lg">{form.phase && Date.parse(form.phase.startsAt) > Date.now() ? `Başvurular ${dateTime(form.phase.startsAt)} saatinde açılacak.` : 'Bu etkinliğin başvuru süresi doldu.'}</p><ButtonLink variant="secondary" href={`/etkinlik/${page.event.slug}`}>Etkinlik sayfasına dön</ButtonLink></div>
            : !user ? <div className="space-y-6"><div><h2 className="text-xl font-bold">Önce öğrenci olduğunu doğrulayalım</h2><p className="mt-1 text-muted">Başvuru yalnızca BAÜN öğrenci e-postasıyla yapılır.</p></div><CodeForm next={`/etkinlik/${page.event.slug}/basvuru`} demo={demo.length > 0} domains={form.allowedEmailDomains} note={`Adresin @${form.allowedEmailDomains.join(' veya @')} ile bitmeli. 6 haneli kod gönderiyoruz, parola gerekmez.`} /></div>
              : !allowed ? <div className="space-y-4"><p className="text-lg"><strong>{user.email}</strong> hesabıyla giriş yaptın. Başvuru için @{form.allowedEmailDomains.join(' veya @')} uzantılı öğrenci e-postan gerekir; panelinden çıkış yapıp o adresle gir.</p><ButtonLink href="/panel">Panelime git</ButtonLink></div>
                : <ApplyStart form={form} user={user} />}
        </div>
      </div>
    </SiteFrame>
  );
}
