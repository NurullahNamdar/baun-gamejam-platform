'use client';
import { LABELS } from '@gj/shared';
import { Bell, ChevronsUpDown, LogOut, Menu, Moon, ShieldCheck, Sun, UserRound, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { cx } from '@/lib/cx';
import { ago, initials } from '@/lib/format';
import { useApi, useRefresh } from '@/lib/providers';
import { Avatar, Button, Empty } from '@/ui';
import { enter } from '../auth/session';
import { MeProvider, useMe } from './context';
import { navFor, PERSONAL, type NavItem } from './nav';
import type { CurrentUser, EventRef } from '@/lib/types';

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === 'dark'), []);
  return <button type="button" aria-label={dark ? 'Açık temaya geç' : 'Koyu temaya geç'} className="grid size-11 place-items-center rounded-lg hover:bg-surface-2" onClick={() => { const next = dark ? 'light' : 'dark'; document.documentElement.dataset.theme = next; try { localStorage.setItem('tema', next); } catch { /* depolama kapalıysa tercih yalnızca bu sayfada geçerlidir */ } setDark(!dark); }}>{dark ? <Sun className="size-5" /> : <Moon className="size-5" />}</button>;
}

interface Notice { id: string; title: string; body: string; link: string | null; createdAt: string; readAt: string | null }
function Notifications() {
  const [open, setOpen] = useState(false);
  const { data } = useApi<{ items: Notice[]; unread: number }>('/me/notifications', { every: 45_000 });
  const refresh = useRefresh();
  const router = useRouter();
  const read = async (ids?: string[]) => { await api('/me/notifications/read', { body: ids ? { ids } : {} }).catch(() => undefined); void refresh('/me/notifications'); };
  return (
    <div className="relative" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button type="button" aria-expanded={open} aria-label={`Bildirimler${data?.unread ? `, ${data.unread} okunmamış` : ''}`} onClick={() => setOpen(!open)} className="relative grid size-11 place-items-center rounded-lg hover:bg-surface-2"><Bell className="size-5" />{Boolean(data?.unread) && <span aria-hidden className="absolute top-1.5 right-1.5 grid min-w-4.5 place-items-center rounded-full bg-[#c4321f] px-1 text-[11px] leading-4.5 font-bold text-white">{data!.unread}</span>}</button>
      {open && <><button type="button" aria-label="Bildirimleri kapat" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
        <div className="fixed inset-x-3 top-16 z-40 max-h-[70dvh] overflow-y-auto rounded-2xl border bg-surface shadow-xl sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-96">
          <div className="sticky top-0 flex items-center justify-between border-b bg-surface px-4 py-2.5"><p className="font-bold">Bildirimler</p>{Boolean(data?.unread) && <Button variant="ghost" size="sm" onClick={() => void read()}>Hepsini okundu say</Button>}</div>
          {data?.items.length ? <ul>{data.items.map((n) => <li key={n.id} className="border-b last:border-0"><button type="button" className={cx('w-full px-4 py-3 text-left hover:bg-surface-2', !n.readAt && 'bg-surface-2')} onClick={() => { if (!n.readAt) void read([n.id]); setOpen(false); if (n.link) router.push(n.link); }}><span className="flex items-baseline justify-between gap-3"><span className={cx('text-sm', !n.readAt && 'font-bold')}>{n.title}</span><span className="shrink-0 text-xs text-muted">{ago(n.createdAt)}</span></span>{n.body && <span className="mt-0.5 block text-[13px] text-muted">{n.body}</span>}</button></li>)}</ul> : <Empty title="Bildirim yok" />}
        </div></>}
    </div>
  );
}

function EventPicker({ events, current }: { events: EventRef[]; current?: EventRef }) {
  const router = useRouter();
  if (!events.length) return null;
  return (
    <label className="relative flex min-h-12 items-center justify-between gap-2 rounded-[10px] border bg-bg px-3 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-link">
      <span className="min-w-0"><span className="block truncate">{current?.name ?? 'Etkinlik seç'}</span>{current && <span className="block text-xs font-normal text-muted">{LABELS.eventStatus[current.status]} · {current.roles.map((r) => LABELS.role[r]).join(', ')}</span>}</span><ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
      <select aria-label="Etkinlik seç" value={current?.slug ?? ''} onChange={(e) => router.push(e.target.value ? `/panel/${e.target.value}` : '/panel')} className="absolute inset-0 cursor-pointer bg-surface text-text opacity-0"><option value="">Bütün etkinliklerim</option>{events.map((e) => <option key={e.slug} value={e.slug}>{e.name}</option>)}</select>
    </label>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const user = useMe();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [path]);
  const event = user.events.find((e) => path === `/panel/${e.slug}` || path.startsWith(`/panel/${e.slug}/`));
  const items: (NavItem & { href: string })[] = event ? navFor(event.roles).map((i) => ({ ...i, href: `/panel/${event.slug}${i.path}` })) : PERSONAL.map((i) => ({ ...i, href: i.path }));
  const active = (i: { href: string; path: string }) => (i.path === '' || i.href === '/panel' ? path === i.href : path === i.href || path.startsWith(`${i.href}/`));
  const groups = [...new Set(items.map((i) => i.group))];
  const link = (i: (typeof items)[number]) => <Link key={i.href} href={i.href} aria-current={active(i) ? 'page' : undefined} className={cx('flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm no-underline transition-colors', active(i) ? 'bg-[var(--corp-bg)] font-bold text-[var(--corp-fg)]' : 'text-muted hover:bg-surface-2 hover:text-text')}><i.icon className="size-4.5 shrink-0" aria-hidden />{i.label}</Link>;
  // Telefonda en sık kullanılan üç ekran altta, kalanı menüde.
  const quick = event ? items.filter((i) => ['', '/takimim', '/juri', '/egitimler', '/devamim', '/basvurular', '/oyunlar'].includes(i.path)).slice(0, 3) : items.slice(0, 3);
  const nav = (
    <>
      <nav aria-label="Panel menüsü" className="flex-1 space-y-4 overflow-y-auto">{groups.map((g) => <div key={g} className="space-y-0.5">{g && <p className="px-3 pb-1 text-xs font-semibold text-muted">{g}</p>}{items.filter((i) => i.group === g).map(link)}</div>)}</nav>
      <div className="space-y-0.5 border-t pt-3">
        {event && link({ ...PERSONAL[1]!, href: PERSONAL[1]!.path })}
        {user.isSystemAdmin && link({ path: '/panel/yonetim', href: '/panel/yonetim', label: 'Sistem yönetimi', icon: ShieldCheck, group: '' })}
        {link({ path: '/panel/profil', href: '/panel/profil', label: 'Profil ve güvenlik', icon: UserRound, group: '' })}
        <button type="button" onClick={() => void api('/auth/logout', { method: 'POST' }).finally(() => enter('/'))} className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-text"><LogOut className="size-4.5" aria-hidden />Çıkış yap</button>
      </div>
    </>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-4 border-r bg-surface p-3.5 lg:flex">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 px-2 no-underline"><span className="font-brand text-base font-extrabold text-link">BAÜN</span><span className="text-[13px] text-muted">Game Jam Platformu</span></Link><EventPicker events={user.events} current={event} />{nav}
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-15 items-center gap-2 border-b bg-surface px-4 lg:px-8">
          <Link href="/" className="font-brand font-extrabold text-link no-underline lg:hidden">BAÜN</Link>
          {event ? <Link href={`/etkinlik/${event.slug}`} className="min-w-0 truncate text-sm text-muted underline-offset-4 hover:underline max-lg:ml-2">{event.status === 'DRAFT' ? `${event.name} (taslak)` : `${event.name} sayfası`}</Link> : <span className="text-sm text-muted max-lg:ml-2">Panelim</span>}
          <div className="ml-auto flex items-center gap-1"><ThemeToggle /><Notifications /><Link href="/panel/profil" className="ml-1 rounded-full"><Avatar text={initials(user.fullName)} /><span className="sr-only">Profil: {user.fullName}</span></Link></div>
        </header>
        <main id="icerik" className="mx-auto w-full max-w-[1440px] flex-1 space-y-6 px-4 py-6 pb-28 lg:px-8 lg:py-8 lg:pb-12">
          {event?.status === 'ARCHIVED' && <p className="rounded-xl bg-[var(--corp-bg)] px-4 py-3 text-sm text-[var(--corp-fg)]">Bu etkinlik arşivlendi. Kayıtlar görüntülenebilir ama değiştirilemez.</p>}{children}
        </main>
      </div>
      <nav aria-label="Hızlı menü" className="fixed inset-x-0 bottom-0 z-20 grid border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden" style={{ gridTemplateColumns: `repeat(${quick.length + 1}, 1fr)` }}>
        {quick.map((i) => <Link key={i.href} href={i.href} aria-current={active(i) ? 'page' : undefined} className={cx('flex min-h-15 flex-col items-center justify-center gap-1 px-1 text-center text-[11px] no-underline', active(i) ? 'font-bold text-link' : 'text-muted')}><i.icon className="size-5" aria-hidden />{i.label}</Link>)}
        <button type="button" onClick={() => setMenu(true)} className="flex min-h-15 flex-col items-center justify-center gap-1 text-[11px] text-muted"><Menu className="size-5" aria-hidden />Menü</button>
      </nav>
      {menu && <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menü"><button type="button" aria-label="Menüyü kapat" className="absolute inset-0 bg-black/55" onClick={() => setMenu(false)} /><div className="absolute inset-y-0 right-0 flex w-[min(320px,88vw)] flex-col gap-4 bg-surface p-4"><div className="flex items-center justify-between"><p className="font-bold">{user.fullName}</p><button type="button" autoFocus aria-label="Kapat" onClick={() => setMenu(false)} className="grid size-11 place-items-center"><X className="size-5" /></button></div><EventPicker events={user.events} current={event} />{nav}</div></div>}
    </div>
  );
}
export function PanelShell({ user, children }: { user: CurrentUser; children: ReactNode }) { return <MeProvider user={user}><Shell>{children}</Shell></MeProvider>; }
