import { describe, expect, it } from 'vitest';
import * as shared from '../dist/index.js';

const { EventSettings, defaultEventSettings, DEFAULT_THEME, ThemeTokens, contrastRatio, rolesHavePermission, EVENT_ROLE, ROLE_PERMISSIONS, ERRORS } = shared;
const day = (n: number) => new Date(Date.UTC(2027, 2, n));
const settings = () => defaultEventSettings({ creativeDeadline: day(1), submissionDeadline: day(10), resultsAt: day(14) });

describe('Etkinlik ayarları', () => {
  it('varsayılanlar şemadan geçer', () => { expect(EventSettings.safeParse(settings()).success).toBe(true); });
  it('bilinmeyen alan, aralık dışı değer, boş takım ve ters oylama tarihi reddedilir', () => {
    const bad = [
      { ...settings(), gizliAlan: 1 },
      { ...settings(), attendance: { ...settings().attendance, requiredPercent: 101 } },
      { ...settings(), teams: { ...settings().teams, composition: { PROGRAMMER: 0, DESIGNER: 0 } } },
      { ...settings(), voting: { enabled: true, opensAt: day(5).toISOString(), closesAt: day(4).toISOString() } },
      { ...settings(), application: { ...settings().application, transcriptMaxMb: 11 } },
    ];
    expect(bad.filter((s) => EventSettings.safeParse(s).success)).toEqual([]);
  });
});

describe('Tema', () => {
  it('kontrast hesabı WCAG tanımına uyar', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#31B7BC', '#31B7BC')).toBe(1);
  });
  it('varsayılan tema geçer; renk dışı değer ve okunmayan metin geçmez', () => {
    expect(ThemeTokens.safeParse(DEFAULT_THEME).success).toBe(true);
    expect(ThemeTokens.safeParse({ ...DEFAULT_THEME, bg: 'red;} body{display:none' }).success).toBe(false);
    expect(ThemeTokens.safeParse({ ...DEFAULT_THEME, text: DEFAULT_THEME.bg }).success).toBe(false);
  });
});

describe('İzinler ve hatalar', () => {
  it('roller birleşir; katılımcı ve jüri yönetim izni taşımaz', () => {
    expect(rolesHavePermission(['JURY', 'PARTICIPANT'], 'jury.evaluate')).toBe(true);
    expect(rolesHavePermission(['JURY', 'PARTICIPANT'], 'application.list')).toBe(false);
    for (const role of EVENT_ROLE) if (role !== 'ORGANIZER') expect(ROLE_PERMISSIONS[role].filter((p) => /^(event|membership|selection|payout\.manage|results|org|audit)/.test(p))).toEqual([]);
  });
  it('her hata kodunun geçerli bir HTTP durumu ve iletisi vardır', () => {
    for (const [status, message] of Object.values(ERRORS)) { expect(status).toBeGreaterThanOrEqual(400); expect(message.length).toBeGreaterThan(5); }
  });
});
