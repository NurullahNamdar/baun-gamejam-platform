import type { ThemeTokens } from '@gj/shared';
import type { CSSProperties } from 'react';

const FONTS = { 'space-grotesk': 'Space Grotesk Variable', inter: 'Inter Variable', bricolage: 'Bricolage Grotesque Variable', outfit: 'Outfit Variable' };

/**
 * Etkinlik teması, kabuk değişkenlerini yalnızca sarmaladığı bölümde ezer. Renkler API'de #RRGGBB olarak doğrulanır.
 * Bağlantı rengi aksandır: aksan–zemin kontrastı kayıt sırasında en az 4.5:1 olacak biçimde denetlenir.
 */
export function eventStyle(t: ThemeTokens): CSSProperties {
  const isDark = parseInt(t.bg.slice(1, 3), 16) + parseInt(t.bg.slice(3, 5), 16) + parseInt(t.bg.slice(5, 7), 16) < 384;
  const mix = (a: string, n: number, b: string) => `color-mix(in srgb, ${a} ${n}%, ${b})`;
  return {
    '--bg': t.bg, '--surface': t.surface, '--surface-2': mix(t.accent, 14, t.surface), '--border': t.border, '--border-input': mix(t.textMuted, 55, t.bg), '--text': t.text, '--muted': t.textMuted,
    '--primary': t.accent, '--primary-fg': t.accentFg, '--accent': t.accent, '--link': t.accent, '--warn': t.accent2, '--progress': t.accent, '--heading': `'${FONTS[t.headingFont]}'`,
    '--calm-bg': mix(t.textMuted, 20, t.surface), '--calm-fg': t.text, '--corp-bg': mix(t.accent, 18, t.surface), '--corp-fg': t.text, '--good-bg': mix(t.accent, 22, t.surface), '--good-fg': t.text, '--care-bg': mix(t.accent2, 24, t.surface), '--care-fg': t.text,
    ...(isDark ? { '--danger': '#ff9d90', '--danger-border': '#ff7a68', '--danger-bg': '#3d1a22', '--bad-bg': '#431b22', '--bad-fg': '#ffb3a8' } : { '--danger': '#a32416', '--danger-border': '#c4321f', '--danger-bg': '#fdecea', '--bad-bg': '#fdecea', '--bad-fg': '#9f1d12' }),
    colorScheme: isDark ? 'dark' : 'light', backgroundColor: 'var(--bg)', color: 'var(--text)',
  } as CSSProperties;
}
export const fileUrl = (id: string, thumb = false) => `/api/v1/files/${id}${thumb ? '?thumb=1' : ''}`;
