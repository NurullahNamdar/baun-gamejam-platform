import { LABELS, type PhaseType, type ThemeLayout } from '@gj/shared';
import { ArrowRight, Lock, MapPin, Trophy } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { dateTime, initials, range, shortDate, time } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { fileUrl } from '@/lib/theme';
import type { EventCard, EventPage } from '@/lib/types';
import { cx } from '@/lib/cx';
import { Avatar, ButtonLink } from '@/ui';
import { Cover, EventTile, GameTile } from './cards';
import { Countdown } from './countdown';

export type Stage = 'SOON' | PhaseType | 'WAITING' | 'DONE';
/** Vitrinin hangi anı anlattığı: tarihler panelden değişince sayfa da kendiliğinden değişir. */
export function stageOf(page: EventPage, now = Date.now()): Stage {
  if (page.event.status === 'ARCHIVED' || page.results.published) return 'DONE';
  const at = (type: PhaseType) => page.phases.find((p) => p.type === type);
  const [application, training, jam] = [at('APPLICATION'), at('TRAINING'), at('JAM')];
  if (application && now < Date.parse(application.startsAt)) return 'SOON';
  if (application && now <= Date.parse(application.endsAt)) return 'APPLICATION';
  if (jam && now >= Date.parse(page.jam.deadline)) return 'RESULTS';
  if (jam && now >= Date.parse(jam.startsAt)) return 'JAM';
  return training && now >= Date.parse(training.startsAt) ? 'TRAINING' : 'WAITING';
}

const Section = ({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-b`} className="mx-auto w-full max-w-[1200px] scroll-mt-24 px-5 py-9 sm:px-6 sm:py-11">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h2 id={`${id}-b`} className="text-3xl font-bold sm:text-4xl">{title}</h2>{aside}</div>{children}
  </section>
);

function Hero({ page, stage }: { page: EventPage; stage: Stage }) {
  const { event, theme, phases, quotas, jam, results } = page;
  const phase = (type: PhaseType) => phases.find((p) => p.type === type);
  const jamPhase = phase('JAM');
  const winner = results.awards.find((a) => a.source === 'JURY')?.winners[0];
  const hud: { label: string; to?: string; live?: string; note?: string } = {
    SOON: { label: 'Başvurular açılıyor', to: phase('APPLICATION')?.startsAt }, APPLICATION: { label: 'Başvurular kapanıyor', to: phase('APPLICATION')?.endsAt, live: 'Başvuru açık' }, WAITING: { label: 'Kamp başlıyor', to: phase('TRAINING')?.startsAt },
    TRAINING: { label: 'Jam başlıyor', to: jamPhase?.startsAt, live: 'Kamp sürüyor' }, JAM: { label: 'Teslime kalan süre', to: jam.deadline, live: 'Jam sürüyor' }, RESULTS: { label: 'Sonuçlar açıklanıyor', to: results.publishAt, live: 'Jüri değerlendiriyor' }, DONE: { label: winner ? 'Birinci oyun' : 'Etkinlik tamamlandı' },
  }[stage];
  const numbers = stage === 'DONE' || stage === 'JAM' || stage === 'RESULTS' ? [[page.stats.participants, 'katılımcı'], [page.stats.teams, 'takım'], [page.stats.games, 'yayında oyun']] : [...quotas.map((q) => [q.capacity, `${LABELS.category[q.category].toLocaleLowerCase('tr')} kontenjanı`]), [page.stats.trainingHours, 'saat eğitim']];
  return (
    <section className={cx('border-b', `pattern-${theme.tokens.pattern}`)}>
      <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 py-12 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:py-16">
        <div className="rise flex min-w-0 flex-col items-start gap-5">
          <p className="rounded-full border border-accent px-3.5 py-1.5 text-[13px] font-semibold text-accent">{event.name}{jamPhase && ` · Jam ${range(jamPhase.startsAt, jamPhase.endsAt)}`}</p>
          <h1 className="text-[clamp(2.5rem,7vw,4.25rem)] leading-[1.02] font-bold tracking-tight">{theme.layout.tagline || event.name}</h1>
          <p className="max-w-xl text-lg leading-relaxed text-muted">{event.summary}</p>
          <div className="flex flex-wrap gap-3">
            {stage === 'APPLICATION' && <ButtonLink size="lg" href={`/etkinlik/${event.slug}/basvuru`}>Başvuruyu başlat<ArrowRight className="size-5" aria-hidden /></ButtonLink>}
            {page.games.length > 0 && <ButtonLink size="lg" variant={stage === 'APPLICATION' ? 'secondary' : 'primary'} href={`/etkinlik/${event.slug}#games`}>Oyunları oyna</ButtonLink>}
            <ButtonLink size="lg" variant="secondary" href={`/etkinlik/${event.slug}#program`}>Programı incele</ButtonLink>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-3 pt-2">{numbers.map(([n, label]) => <div key={label} className="flex flex-col-reverse"><dt className="text-[13px] text-muted">{label}</dt><dd className="font-pixel text-[40px] leading-none font-bold">{n}</dd></div>)}</dl>
        </div>
        <div className="rise min-w-0 overflow-hidden rounded-[20px] border-2 border-accent bg-surface" style={{ animationDelay: '90ms' }}>
          <Cover id={stage === 'DONE' && winner?.coverFileId ? winner.coverFileId : theme.coverFileId} eager className="border-b-2 border-accent" />
          <div className="space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 text-sm"><span className="font-semibold">{hud.label}</span>{hud.live && <span className="flex items-center gap-2 text-[13px] font-semibold text-accent"><span aria-hidden className="blink size-2 rounded-full bg-accent" />{hud.live}</span>}</div>
            {hud.to ? <><Countdown to={hud.to} label={hud.label} /><p className="text-[13px] text-muted">{dateTime(hud.to)}</p></> : winner ? <Link href={`/oyun/${winner.slug}`} className="flex items-center gap-3 no-underline hover:underline"><Trophy className="size-7 text-warn" aria-hidden /><span><span className="block font-heading text-xl font-bold">{winner.title}</span><span className="text-sm text-muted">{winner.team}</span></span></Link> : <p className="text-muted">Bu etkinlik arşivlendi.</p>}
          </div>
          <div className="flex items-center gap-4 border-t border-dashed border-input px-5 py-4 sm:px-6">
            {jam.title ? <div><p className="text-[13px] text-muted">Yarışma teması</p><p className="font-heading text-xl font-bold text-warn">{jam.title}</p></div> : <><Lock className="size-6 shrink-0 text-warn" aria-hidden /><div><p aria-hidden className="font-pixel text-lg font-bold tracking-[0.25em] text-warn">? ? ? ? ?</p><p className="text-[13px] text-muted">Yarışma teması {jam.revealAt ? `${dateTime(jam.revealAt)} saatinde` : 'Jam başlarken'} açıklanır.</p></div></>}
          </div>
        </div>
      </div>
    </section>
  );
}

const PHASE_TEXT: Record<PhaseType, string> = { APPLICATION: 'Form ve transkript. Adaylar puanlanır, asil ve yedek listeler oluşur.', TRAINING: 'Atölyeler, ders materyalleri ve QR kodla yoklama.', JAM: 'Tema açıklanır, takımlar geliştirir ve sürüm sürüm teslim eder.', RESULTS: 'Jüri değerlendirmesi, halkın favorisi ve ödüller.' };

export function EventView({ page, archive = [], photos = [] }: { page: EventPage; archive?: EventCard[]; photos?: { id: string; altText: string }[] }) {
  const { event, phases, results, people, sponsors } = page;
  const stage = stageOf(page), now = Date.now();
  const awards = results.awards.filter((a) => a.winners.length);
  const sections: Record<ThemeLayout['sections'][number]['key'], ReactNode> = {
    program: (
      <Section key="program" id="program" title="Etkinlik akışı">
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {phases.map((p, i) => { const active = now >= Date.parse(p.startsAt) && now <= Date.parse(p.endsAt); const past = now > Date.parse(p.endsAt); return (
            <li key={p.type} aria-current={active ? 'step' : undefined} className={cx('flex flex-col gap-2 rounded-2xl bg-surface p-5', active ? 'border-2 border-accent' : 'border')}>
              <span className={cx('font-pixel text-xl leading-none', active ? 'text-accent' : 'text-muted')}>0{i + 1}{active ? ' · ŞU AN' : ''}</span><h3 className="text-lg font-bold">{LABELS.phase[p.type]}</h3><p className="text-sm text-muted">{PHASE_TEXT[p.type]}</p><p className="mt-auto pt-1 text-[13px] font-medium">{range(p.startsAt, p.endsAt)}{past && <span className="text-muted"> · tamamlandı</span>}</p>
            </li>); })}
        </ol>
        {event.descriptionMd && <div className="mt-8 grid gap-8 lg:grid-cols-2"><Markdown text={event.descriptionMd} className="text-base text-muted" />{event.rulesMd && <details className="self-start rounded-2xl border bg-surface px-5 py-4"><summary className="font-semibold">Katılım kuralları</summary><Markdown text={event.rulesMd} className="pt-3 text-[15px] text-muted" /></details>}</div>}
      </Section>
    ),
    trainings: page.program.length > 0 && (
      <Section key="trainings" id="trainings" title="Kampta neler var?">
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {page.program.map((t) => (
            <li key={t.id} className="flex flex-col gap-2 rounded-2xl border bg-surface p-5"><div className="flex items-baseline justify-between gap-3 text-[13px]"><span className="font-pixel text-2xl leading-none text-accent">{shortDate(t.startsAt)}</span><span className="text-muted">{time(t.startsAt)}–{time(t.endsAt)}</span></div><h3 className="text-lg font-bold">{t.title}</h3><p className="text-sm text-muted">{t.descriptionMd}</p><p className="mt-auto flex flex-wrap items-center gap-x-3 pt-1 text-[13px] text-muted"><span className="flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{t.location}</span>{t.staff.length > 0 && <span>{t.staff.join(', ')}</span>}</p></li>
          ))}
        </ul>
      </Section>
    ),
    eligibility: stage !== 'DONE' && (
      <Section key="eligibility" id="eligibility" title="Kimler başvurabilir?">
        <dl className="grid gap-x-8 gap-y-6 rounded-[20px] border bg-surface p-6 sm:grid-cols-2 sm:p-8 lg:grid-cols-4">
          {[['BAÜN öğrencileri', `${page.eligibility.emailDomains.map((d) => `@${d}`).join(', ')} adresine gelen kodla doğrulanır.`], ['Programcı veya tasarımcı', `Takımlar ${page.eligibility.teamComposition.PROGRAMMER} programcı ve ${page.eligibility.teamComposition.DESIGNER} tasarımcıdan oluşur, kontenjanlar ayrıdır.`], [page.eligibility.classYears.length ? `${page.eligibility.classYears.join('. ve ')}. sınıflara öncelik` : 'Bütün sınıflar', 'Önceki yıl kabul edilmeyenler de ek puan alır.'], [`Kampa en az %${page.eligibility.attendancePercent} devam`, 'Katılım belgesi için gerekir. Devam durumun panelinde görünür.']].map(([title, text]) => <div key={title}><dt className="mb-1 font-bold">{title}</dt><dd className="text-sm text-muted">{text}</dd></div>)}
        </dl>
      </Section>
    ),
    people: (people.length > 0 || page.teams.length > 0) && (
      <Section key="people" id="people" title="Ekip">
        <ul className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">{people.map((p) => <li key={`${p.name}${p.role}`} className="flex gap-3.5"><Avatar text={initials(p.name)} className="size-11" /><div className="min-w-0"><p className="font-bold">{p.name}</p><p className="text-sm text-accent">{p.title || LABELS.role[p.role]}<span className="text-muted">{p.title && ` · ${LABELS.role[p.role]}`}</span></p>{p.bio && <p className="mt-0.5 text-sm text-muted">{p.bio}</p>}</div></li>)}</ul>
        {page.teams.length > 0 && <><h3 className="mt-10 mb-4 text-2xl font-bold">Takımlar</h3><ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{page.teams.map((t) => <li key={t.name} className="rounded-2xl border bg-surface p-4.5">{t.logoFileId && <img src={fileUrl(t.logoFileId, true)} alt="" className="mb-2 size-10 rounded-lg object-cover" />}<p className="font-bold">{t.name}</p><ul className="mt-1.5 space-y-0.5 text-sm text-muted">{t.members.map((m, i) => <li key={i}>{m.name} · {LABELS.category[m.role]}</li>)}</ul></li>)}</ul></>}
      </Section>
    ),
    games: page.games.length > 0 && <Section key="games" id="games" title={stage === 'DONE' ? 'Oyunlar' : 'İlk oyunlar yayında'} aside={stage === 'JAM' || stage === 'RESULTS' ? <p className="text-sm text-muted">Beğendiğine oyun sayfasından oy ver.</p> : undefined}><ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{page.games.map((g) => <li key={g.id} className="grid"><GameTile game={g} /></li>)}</ul></Section>,
    archive: archive.length > 0 && <Section key="archive" id="archive" title="Geçmiş jam’ler" aside={<Link href="/arsiv" className="font-semibold text-accent underline-offset-4 hover:underline">Bütün arşiv</Link>}><ul className="grid gap-5 md:grid-cols-2">{archive.slice(0, 2).map((e) => <li key={e.slug} className="grid"><EventTile event={e} /></li>)}</ul></Section>,
    sponsors: sponsors.length > 0 && <Section key="sponsors" id="sponsors" title="Destekçiler"><ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">{sponsors.map((s) => { const body = <>{s.logoFileId ? <img src={fileUrl(s.logoFileId, true)} alt={s.name} className="h-10 object-contain" /> : <span className="font-heading text-lg font-bold">{s.name}</span>}<span className="text-[13px] text-muted">{s.tier}</span></>; const box = 'flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border bg-surface p-4 text-center no-underline'; return <li key={s.name} className="grid">{s.url ? <a href={s.url} rel="noopener noreferrer sponsored" target="_blank" className={cx(box, 'hover:border-accent')}>{body}</a> : <div className={box}>{body}</div>}</li>; })}</ul></Section>,
    faq: page.faq.length > 0 && <Section key="faq" id="faq" title="Sık sorulanlar"><div className="grid gap-3">{page.faq.map((f) => <details key={f.question} className="rounded-2xl border bg-surface px-5 py-4"><summary className="font-semibold">{f.question}</summary><Markdown text={f.answerMd} className="pt-3 text-muted" /></details>)}</div></Section>,
  };
  return (
    <>
      <Hero page={page} stage={stage} />
      {awards.length > 0 && (
        <Section id="sonuclar" title="Kazananlar">
          <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
            {awards.filter((a) => a.source === 'JURY').map((a) => <ol key={a.name} aria-label={a.name} className="grid gap-4 sm:grid-cols-3">{a.winners.map((w) => <li key={w.place}><Link href={`/oyun/${w.slug}`} className={cx('flex h-full flex-col overflow-hidden rounded-2xl bg-surface no-underline', w.place === 1 ? 'border-2 border-warn' : 'border')}><Cover id={w.coverFileId} /><div className="p-4"><p className="font-pixel text-4xl leading-none text-warn">{w.place}.</p><p className="font-heading text-lg font-bold">{w.title}</p><p className="text-sm text-muted">{w.team}</p></div></Link></li>)}</ol>)}
            <ul className="grid content-start gap-4">{awards.filter((a) => a.source !== 'JURY').flatMap((a) => a.winners.map((w) => <li key={a.name}><Link href={`/oyun/${w.slug}`} className="block rounded-2xl border bg-surface p-5 no-underline hover:border-accent"><span className="text-sm font-semibold text-accent">{a.name}</span><span className="block font-heading text-xl font-bold">{w.title}</span><span className="text-sm text-muted">{w.team}</span></Link></li>))}</ul>
          </div>
        </Section>
      )}
      {(stage === 'JAM' || stage === 'RESULTS' || stage === 'DONE') && sections.games}
      {page.theme.layout.sections.filter((s) => s.visible && !(s.key === 'games' && ['JAM', 'RESULTS', 'DONE'].includes(stage))).map((s) => sections[s.key])}
      {photos.length > 0 && <Section id="galeri" title="Kareler" aside={<Link href={`/etkinlik/${event.slug}/galeri`} className="font-semibold text-accent underline-offset-4 hover:underline">Galeriye git</Link>}><ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">{photos.slice(0, 4).map((p) => <li key={p.id}><Link href={`/etkinlik/${event.slug}/galeri`}><img src={`/api/v1/media/${p.id}/file?thumb=1`} alt={p.altText} loading="lazy" className="pixelated aspect-video w-full rounded-xl border object-cover" /></Link></li>)}</ul></Section>}
    </>
  );
}
