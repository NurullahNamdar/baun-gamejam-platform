import type { ReactNode } from 'react';
import { Brand } from '@/features/site/frame';

export function AuthShell({ title, text, children, aside }: { title: string; text?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b bg-surface"><div className="mx-auto flex max-w-[1100px] items-center px-5 py-2.5"><Brand /></div></header>
      <main id="icerik" className={`mx-auto grid w-full gap-10 px-5 py-10 ${aside ? 'max-w-[1100px] lg:grid-cols-[1fr_1.25fr] lg:py-16' : 'max-w-lg lg:py-16'}`}>
        <div><h1 className="text-3xl font-bold">{title}</h1>{text && <p className="mt-2 text-muted">{text}</p>}<div className="mt-7 rounded-2xl border bg-surface p-5 sm:p-6">{children}</div></div>{aside}
      </main>
    </div>
  );
}
