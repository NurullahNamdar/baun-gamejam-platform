import { z } from 'zod';

export const HEADING_FONTS = ['space-grotesk', 'inter', 'bricolage', 'outfit'] as const;
export const BACKGROUND_PATTERNS = ['grid', 'dots', 'scanlines', 'none'] as const;
export const HOME_SECTIONS = ['program', 'trainings', 'eligibility', 'people', 'games', 'archive', 'sponsors', 'faq'] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Renk #RRGGBB biçiminde olmalı.');

function luminance(color: string): number {
  const channel = (offset: number) => {
    const c = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG 2.x kontrast oranı (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Zemine göre okunur olan metin rengini önerir. */
export function readableOn(background: string): string {
  return contrastRatio('#FFFFFF', background) >= contrastRatio('#0B0A1F', background) ? '#FFFFFF' : '#0B0A1F';
}

export const MIN_CONTRAST = 4.5;
const PAIRS = [
  ['text', 'bg'], ['text', 'surface'], ['textMuted', 'bg'], ['textMuted', 'surface'], ['accent', 'bg'], ['accent2', 'bg'], ['accentFg', 'accent'],
] as const;

export const ThemeTokens = z.strictObject({
  bg: hex, surface: hex, border: hex, text: hex, textMuted: hex, accent: hex, accent2: hex, accentFg: hex,
  headingFont: z.enum(HEADING_FONTS),
  pattern: z.enum(BACKGROUND_PATTERNS),
}).superRefine((t, ctx) => {
  for (const [fg, bg] of PAIRS) {
    const ratio = contrastRatio(t[fg], t[bg]);
    if (ratio < MIN_CONTRAST) {
      ctx.addIssue({
        code: 'custom', path: [fg],
        message: `Kontrast yetersiz (${ratio.toFixed(1)}:1). Bu renk çifti en az 4.5:1 olmalı.`,
      });
    }
  }
});
export type ThemeTokens = z.infer<typeof ThemeTokens>;

export const ThemeLayout = z.strictObject({
  tagline: z.string().max(120),
  sections: z.array(z.strictObject({ key: z.enum(HOME_SECTIONS), visible: z.boolean() }))
    .refine((s) => new Set(s.map((x) => x.key)).size === s.length, 'Bölümler tekrar edemez.'),
});
export type ThemeLayout = z.infer<typeof ThemeLayout>;
