import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource/jersey-15';
import '@fontsource-variable/montserrat';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/outfit';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { Providers } from '@/lib/providers';

export const metadata: Metadata = {
  title: { default: 'BAÜN Game Jam', template: '%s · BAÜN Game Jam' },
  description: 'Balıkesir Üniversitesi oyun geliştirme kampı ve Game Jam platformu.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0B0A1F' };

/** Tema tercihi sayfa boyanmadan uygulanır; açık temadan koyuya sıçrama olmaz. */
const themeScript = `try{var t=localStorage.getItem('tema')}catch(e){}document.documentElement.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="tr" suppressHydrationWarning>
      <head><script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <a href="#icerik" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-fg">İçeriğe geç</a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
