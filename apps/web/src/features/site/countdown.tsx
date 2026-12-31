'use client';
import { useEffect, useState } from 'react';
import { cx } from '@/lib/cx';

/** Sunucu ile istemci arasında fark oluşmasın diye rakamlar ilk boyamadan sonra gelir. Ekran okuyucuya her saniye değil, tek cümle okunur. */
export function Countdown({ to, done = 'Süre doldu', small, label }: { to: string; done?: string; small?: boolean; label: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = now === null ? null : Math.max(0, Math.floor((Date.parse(to) - now) / 1000));
  if (left === 0) return <p className="font-pixel text-3xl font-bold text-warn">{done}</p>;
  const parts = left === null ? ['--', '--', '--', '--'] : [Math.floor(left / 86_400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60].map((n) => String(n).padStart(2, '0'));
  return (
    <div role="timer" aria-label={left === null ? label : `${label}: ${parts[0]} gün ${parts[1]} saat ${parts[2]} dakika`}>
      <div aria-hidden className="grid grid-cols-4 gap-2">
        {['gün', 'saat', 'dakika', 'saniye'].map((unit, i) => <div key={unit} className={cx('flex flex-col items-center rounded-xl bg-bg', small ? 'gap-0.5 py-2' : 'gap-1 py-3.5')}><span className={cx('font-pixel leading-none font-bold tabular', small ? 'text-3xl' : 'text-4xl sm:text-5xl', i === 3 && 'text-warn')}>{parts[i]}</span><span className="text-xs text-muted">{unit}</span></div>)}
      </div>
    </div>
  );
}
