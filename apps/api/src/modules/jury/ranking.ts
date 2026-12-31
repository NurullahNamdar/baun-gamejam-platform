import type { EventSettings } from '@gj/shared';

export interface JuryCriterion { id: string; minScore: number; maxScore: number; weight: number }
export interface Evaluation { gameId: string; scores: ReadonlyMap<string, number> }
export interface RankedGame { gameId: string; score: number; topCriterion: number; submittedAt: Date; place: number; note: string }

/** Puan, kriterin kendi aralığında 0–1'e indirgenir; ağırlıkların toplamı 100 olduğundan sonuç 0–100 arasındadır. */
export function evaluationScore(criteria: JuryCriterion[], scores: ReadonlyMap<string, number>): number {
  return criteria.reduce((sum, c) => sum + (((scores.get(c.id) ?? c.minScore) - c.minScore) / (c.maxScore - c.minScore)) * c.weight, 0);
}

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const equal = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** Jüri ortalamasına göre sıralar. Eşitlikte ayardaki kurallar sırayla uygulanır, hangisinin belirleyici olduğu not edilir. */
export function rankGames(games: { id: string; submittedAt: Date }[], criteria: JuryCriterion[], evaluations: Evaluation[], tieBreakers: EventSettings['results']['tieBreakers']): RankedGame[] {
  const heaviest = [...criteria].sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))[0];
  const rows = games.map((g) => {
    const own = evaluations.filter((e) => e.gameId === g.id);
    return { gameId: g.id, submittedAt: g.submittedAt, score: mean(own.map((e) => evaluationScore(criteria, e.scores))), topCriterion: heaviest ? mean(own.map((e) => e.scores.get(heaviest.id) ?? 0)) : 0, place: 0, note: '' };
  });
  const rules = {
    TOP_CRITERION: { label: 'en ağırlıklı kriter', compare: (a: RankedGame, b: RankedGame) => (equal(a.topCriterion, b.topCriterion) ? 0 : b.topCriterion - a.topCriterion) },
    EARLIER_SUBMISSION: { label: 'daha erken teslim', compare: (a: RankedGame, b: RankedGame) => a.submittedAt.getTime() - b.submittedAt.getTime() },
  };
  const decide = (a: RankedGame, b: RankedGame): { order: number; rule?: string } => {
    if (!equal(a.score, b.score)) return { order: b.score - a.score };
    for (const key of tieBreakers) {
      const order = rules[key].compare(a, b);
      if (order !== 0) return { order, rule: rules[key].label };
    }
    return { order: a.gameId.localeCompare(b.gameId), rule: 'organizatör kararı gerekli' };
  };
  rows.sort((a, b) => decide(a, b).order);
  rows.forEach((row, i) => {
    row.place = i + 1;
    const next = rows[i + 1];
    const rule = next && decide(row, next).rule;
    if (rule) row.note = `Eşitlik kuralı: ${rule}`;
  });
  return rows;
}
