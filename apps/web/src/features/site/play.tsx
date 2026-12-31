'use client';
import { Heart, Maximize2, Play } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useApi, useRefresh } from '@/lib/providers';
import { api, setCsrf } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { CurrentUser } from '@/lib/types';
import { Button, ButtonLink, FormError, useSubmit } from '@/ui';
import { Cover } from './cards';

/** Oyun ayrı bir adresten, sandbox içinde açılır; oturum çerezine ve site verisine erişemez. Ancak tıklanınca yüklenir. */
export function Player({ url, title, coverId }: { url: string; title: string; coverId: string | null }) {
  const [on, setOn] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} className="relative overflow-hidden rounded-[20px] border-2 border-accent bg-black">
      {on ? <><iframe src={url} title={title} sandbox="allow-scripts allow-pointer-lock" allow="fullscreen; gamepad" referrerPolicy="no-referrer" className="block aspect-[16/10] w-full" onLoad={(e) => e.currentTarget.focus()} /><Button variant="secondary" size="sm" className="absolute right-3 bottom-3 opacity-80 hover:opacity-100" onClick={() => void box.current?.requestFullscreen()}><Maximize2 className="size-4" aria-hidden />Tam ekran</Button></>
        : <button type="button" onClick={() => setOn(true)} aria-label={`Oyna: ${title}`} className="group relative block w-full"><Cover id={coverId} eager ratio="aspect-[16/10]" className="opacity-75 transition-opacity group-hover:opacity-100" /><span className="absolute inset-0 grid place-items-center"><span className="flex items-center gap-3 rounded-full bg-primary px-7 py-4 text-lg font-bold text-primary-fg transition-transform group-hover:scale-105"><Play className="size-6 fill-current" aria-hidden />Oyna</span></span></button>}
    </div>
  );
}

export function VoteBox({ slug, gameId, path }: { slug: string; gameId: string; path: string }) {
  const me = useApi<{ user: CurrentUser | null }>('/auth/me');
  const user = me.data?.user;
  const state = useApi<{ isOpen: boolean; closesAt: string; votedFor: string | null }>(user ? `/votes/${slug}` : null);
  const form = useSubmit();
  const refresh = useRefresh();
  if (me.isPending || (user && state.isPending)) return <div className="skeleton h-28" />;
  if (user && state.data && !state.data.isOpen && !state.data.votedFor) return null;
  return (
    <div className="space-y-3 rounded-2xl border bg-surface p-5">
      <h2 className="text-lg font-bold">Halkın favorisi</h2>
      {!user ? <><p className="text-sm text-muted">E-postanı doğrulayan herkes bir kez oy verebilir. Hesap veya parola gerekmez.</p><ButtonLink href={`/giris?yontem=kod&sonra=${encodeURIComponent(path)}`} className="w-full"><Heart className="size-4" aria-hidden />E-postayla oy ver</ButtonLink></>
        : state.data?.votedFor ? <p className="flex items-center gap-2 font-semibold text-accent"><Heart className="size-5 fill-current" aria-hidden />{state.data.votedFor === gameId ? 'Oyunu bu oyuna verdin.' : 'Bu etkinlikte oyunu kullandın.'}</p>
          : <><p className="text-sm text-muted">Tek oy hakkın var ve sonradan değiştirilemez. Oylama {state.data && dateTime(state.data.closesAt)} saatinde kapanıyor.</p><FormError>{form.error}</FormError><Button className="w-full" pending={form.pending} onClick={() => { setCsrf(user.csrfToken); void form.run(() => api(`/votes/${slug}`, { body: { gameId } })).then(() => refresh('/votes')); }}><Heart className="size-4" aria-hidden />Bu oyuna oy ver</Button></>}
    </div>
  );
}
