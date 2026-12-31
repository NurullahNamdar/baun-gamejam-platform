import type { EventSettings } from './settings.js';
import { HOME_SECTIONS, type ThemeLayout, type ThemeTokens } from './theme.js';

/** Yalnızca yeni etkinlik oluşturulurken başlangıç değeri olarak kullanılır; sonrasında panelden değişir. */
export function defaultEventSettings(dates: { creativeDeadline: Date; submissionDeadline: Date; resultsAt: Date }): EventSettings {
  return {
    schemaVersion: 1,
    application: { allowedEmailDomains: ['ogr.balikesir.edu.tr'], emailMustMatchStudentNo: true, transcriptMaxMb: 10 },
    selection: {
      priorityClassYears: [2, 3], priorityClassBonus: 5, priorRejectionBonus: 5, invitationResponseHours: 72, autoInviteWaitlist: true,
    },
    attendance: { requiredPercent: 80, warnBelowPercent: 85, lateAfterMinutes: 15, excusedCountsAsPresent: false, qrRotateSeconds: 30 },
    teams: { teamCount: 8, composition: { PROGRAMMER: 2, DESIGNER: 1 }, balanceByScore: true },
    jam: {
      submissionDeadline: dates.submissionDeadline.toISOString(), creativeDeadline: dates.creativeDeadline.toISOString(),
      requireAttendance: true, buildMaxMb: 50,
    },
    results: { publishAt: dates.resultsAt.toISOString(), tieBreakers: ['TOP_CRITERION', 'EARLIER_SUBMISSION'] },
    voting: { enabled: true, opensAt: dates.submissionDeadline.toISOString(), closesAt: dates.resultsAt.toISOString() },
    storage: { userQuotaMb: 200, teamQuotaMb: 500 },
    retention: { transcriptDays: 180 },
  };
}

export const DEFAULT_THEME: ThemeTokens = {
  bg: '#0B0A1F', surface: '#14123A', border: '#2B2858', text: '#ECEBFA', textMuted: '#B9BAD3',
  accent: '#31B7BC', accent2: '#F28F25', accentFg: '#0B0A1F', headingFont: 'space-grotesk', pattern: 'grid',
};

export const DEFAULT_LAYOUT: ThemeLayout = {
  tagline: 'Kampta öğren, Jam’de üret.',
  sections: HOME_SECTIONS.map((key) => ({ key, visible: true })),
};
