import type { EventSettings } from '@gj/shared';

export interface Criterion { id: string; weight: number; maxScore: number }

/** Bir değerlendirmenin 0–100 arası ağırlıklı puanı. */
export function weightedScore(criteria: Criterion[], scores: ReadonlyMap<string, number>): number {
  return criteria.reduce((sum, c) => sum + ((scores.get(c.id) ?? 0) / c.maxScore) * c.weight, 0);
}

/** Öncelikli sınıf ve önceki yıllarda reddedilme bonusu (gereksinim 04). */
export function priorityBonus(app: { classYear: number; priorRejections: number }, s: EventSettings['selection']): number {
  return (s.priorityClassYears.includes(app.classYear) ? s.priorityClassBonus : 0) + (app.priorRejections > 0 ? s.priorRejectionBonus : 0);
}

export const round2 = (n: number): number => Math.round(n * 100) / 100;
export const weightsValid = (weights: number[]): boolean => weights.length > 0 && Math.abs(weights.reduce((a, b) => a + b, 0) - 100) < 0.005;

export interface Candidate { id: string; total: number; gpa: number; submittedAt: Date }

/** Toplam puan → not ortalaması → erken başvuru. Aynı girdi her zaman aynı sırayı verir. */
export function rankCandidates<T extends Candidate>(candidates: T[]): T[] {
  return [...candidates].sort((a, b) => b.total - a.total || b.gpa - a.gpa || a.submittedAt.getTime() - b.submittedAt.getTime() || a.id.localeCompare(b.id));
}
