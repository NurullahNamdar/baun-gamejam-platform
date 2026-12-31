import { LABELS } from '@gj/shared';
import { Code2, Download, ExternalLink, Trophy, Video } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Cover } from '@/features/site/cards';
import { SiteFrame } from '@/features/site/frame';
import { Player, VoteBox } from '@/features/site/play';
import { Markdown } from '@/lib/markdown';
import { serverApi } from '@/lib/server';
import { fileUrl } from '@/lib/theme';
import type { GamePage } from '@/lib/types';
import { ButtonAnchor } from '@/ui';

type Props = { params: Promise<{ slug: string }> };
const load = async ({ params }: Props) => serverApi<GamePage>(`/public/games/${encodeURIComponent((await params).slug)}`);
export async function generateMetadata(props: Props): Promise<Metadata> { const g = await load(props); return { title: g.title, description: g.descriptionMd.slice(0, 150) }; }

export default async function Page(props: Props) {
  const game = await load(props);
  const { build, team, event } = game;
  return (
    <SiteFrame tokens={game.tokens} nav={[{ href: `/etkinlik/${event.slug}`, label: event.name }]}>
      <p className="text-sm text-muted"><Link href={`/etkinlik/${event.slug}#games`} className="text-accent underline-offset-4 hover:underline">{event.name}</Link> · {team.name}</p>
      <h1 className="mt-1 mb-6 text-4xl font-bold sm:text-5xl">{game.title}</h1>
      <div className="grid gap-8 lg:grid-cols-[1.9fr_1fr]">
        <div className="min-w-0 space-y-8">
          {build?.playUrl ? <Player url={build.playUrl} title={game.title} coverId={game.coverFileId} /> : <Cover id={game.coverFileId} eager alt={`${game.title} kapak görseli`} className="rounded-[20px] border-2 border-accent" />}
          {game.howToPlay && <section className="rounded-2xl border bg-surface p-5"><h2 className="mb-2 text-lg font-bold">Nasıl oynanır?</h2><Markdown text={game.howToPlay} className="text-muted" /></section>}
          <Markdown text={game.descriptionMd} className="text-lg" />
          {game.screenshotIds.length > 0 && <ul className="grid gap-4 sm:grid-cols-2">{game.screenshotIds.map((id, i) => <li key={id}><a href={fileUrl(id)} target="_blank" rel="noopener"><Cover id={id} alt={`${game.title} ekran görüntüsü ${i + 1}`} className="rounded-xl border" /></a></li>)}</ul>}
        </div>
        <aside className="space-y-5">
          {game.awards.map((a) => <p key={a.name} className="flex items-center gap-3 rounded-2xl border-2 border-warn bg-surface p-4 font-bold"><Trophy className="size-6 shrink-0 text-warn" aria-hidden />{a.places > 1 ? `${a.name}: ${a.place}.` : a.name}</p>)}
          {event.status === 'PUBLISHED' && <VoteBox slug={event.slug} gameId={game.id} path={`/oyun/${game.slug}`} />}
          <div className="flex flex-col gap-2.5">
            {build?.hasDownload && <ButtonAnchor href={`/api/v1/builds/${build.id}/download`}><Download className="size-4" aria-hidden />Sürüm {build.versionNo} · indir</ButtonAnchor>}
            {build?.downloadUrl && <ButtonAnchor href={build.downloadUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" aria-hidden />İndirme sayfası</ButtonAnchor>}
            {game.videoUrl && <ButtonAnchor href={game.videoUrl} target="_blank" rel="noopener noreferrer"><Video className="size-4" aria-hidden />Tanıtım videosu</ButtonAnchor>}
            {game.githubUrl && <ButtonAnchor href={game.githubUrl} target="_blank" rel="noopener noreferrer"><Code2 className="size-4" aria-hidden />Kaynak kodu</ButtonAnchor>}
          </div>
          <dl className="space-y-3 rounded-2xl border bg-surface p-5 text-sm">{[['Tür', game.genre], ['Oyun motoru', game.engine], ['Teknolojiler', game.technologies.join(', ')], ['Yüklenen sürüm', String(game.versions)]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl>
          <section className="rounded-2xl border bg-surface p-5"><h2 className="text-lg font-bold">{team.name}</h2>{team.bio && <p className="mt-1 text-sm text-muted">{team.bio}</p>}<ul className="mt-3 space-y-2 text-sm">{team.members.map((m, i) => <li key={i} className="flex justify-between gap-3"><span className="font-semibold">{m.name}</span><span className="text-muted">{m.credit ?? LABELS.category[m.role]}</span></li>)}</ul></section>
        </aside>
      </div>
    </SiteFrame>
  );
}
