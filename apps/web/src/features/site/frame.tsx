import type { ThemeTokens } from '@gj/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { eventStyle } from '@/lib/theme';
import { currentUser } from '@/lib/server';
import { cx } from '@/lib/cx';
import { ButtonLink } from '@/ui';

export function Brand({ tag = 'GAME JAM', href = '/' }: { tag?: string; href?: string }) {
  return <Link href={href} className="flex min-h-11 items-center gap-3 no-underline"><span className="font-brand text-base font-extrabold tracking-wide">BAÜN</span><span aria-hidden className="h-5 w-px bg-border" /><span className="font-pixel text-2xl text-link">{tag}</span></Link>;
}

/** Vitrin sayfalarının çerçevesi: üst menü, tema değişkenleri ve alt bilgi. */
export async function SiteFrame({ tokens, nav = [], cta, children, wide }: { tokens: ThemeTokens; nav?: { href: string; label: string }[]; cta?: ReactNode; children: ReactNode; wide?: boolean }) {
  const user = await currentUser();
  return (
    <div style={eventStyle(tokens)} className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b bg-bg/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-5 px-5 py-2.5 sm:px-6">
          <Brand />
          <nav aria-label="Site menüsü" className="order-3 -mx-2 flex w-full gap-1 overflow-x-auto text-sm text-muted md:order-none md:mx-0 md:w-auto">
            {[...nav, { href: '/arsiv', label: 'Arşiv' }, { href: '/nasil-incelenir', label: 'Nasıl incelenir?' }].map((l) => <Link key={l.href} href={l.href} className="flex min-h-11 shrink-0 items-center rounded-lg px-2.5 no-underline hover:text-text">{l.label}</Link>)}
          </nav>
          <div className="flex gap-2">{user ? <ButtonLink href="/panel" variant="secondary">Panelim</ButtonLink> : <ButtonLink href="/giris" variant="secondary">Giriş yap</ButtonLink>}{cta && <div className="hidden sm:block">{cta}</div>}</div>
        </div>
      </header>
      <main id="icerik" className={cx('flex-1', !wide && 'mx-auto w-full max-w-[1200px] px-5 py-10 sm:px-6')}>{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-6 text-sm text-muted sm:px-6">
          <span><span className="font-brand font-extrabold text-text">BAÜN</span> · Bilgisayar Mühendisliği</span>
          <nav aria-label="Alt menü" className="flex flex-wrap gap-x-5">{[['/dogrula', 'Belge doğrula'], ['/gizlilik', 'Gizlilik'], ['/hakkinda', 'Proje hakkında']].map(([href, label]) => <Link key={href} href={href!} className="flex min-h-11 items-center underline-offset-4 hover:underline">{label}</Link>)}</nav>
        </div>
      </footer>
    </div>
  );
}
