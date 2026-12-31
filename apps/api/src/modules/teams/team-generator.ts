import type { Category, EventSettings } from '@gj/shared';
import { AppError } from '../../common/errors.js';
import type { TeamDraft } from '../../db/schema/index.js';

export interface Player { userId: string; category: Category; score: number }

/** Tohumlu üreteç: aynı tohum ve katılımcı listesi her zaman aynı takımları verir, sonuç tekrar üretilebilir. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Önce kuralların karşılanabildiğini denetler; karşılanmıyorsa hiçbir takım üretmez (AT-10).
 * Dengeleme açıksa oyuncular puana göre takım sayısı kadar dilimlere ayrılır, dilim içi karıştırılır
 * ve her dilimde en yüksek puan o ana kadarki toplamı en düşük takıma gider.
 */
export function generateTeams(players: readonly Player[], rules: EventSettings['teams'], seed: number): { teams: TeamDraft[]; unassigned: string[] } {
  const random = seeded(seed);
  const categories: Category[] = ['PROGRAMMER', 'DESIGNER'];
  const shortages = categories.flatMap((c) => {
    const [need, have] = [rules.teamCount * rules.composition[c], players.filter((p) => p.category === c).length];
    return have < need ? [`${c === 'PROGRAMMER' ? 'programcı' : 'tasarımcı'}: ${need} gerekli, ${have} var`] : [];
  });
  if (shortages.length) throw new AppError('TEAM_RULES_UNSATISFIABLE', { message: `Katılımcı sayısı takım kurallarını karşılamıyor (${shortages.join('; ')}).` });

  const teams = Array.from({ length: rules.teamCount }, (_, i) => ({ name: `Takım ${i + 1}`, members: [] as TeamDraft['members'], total: 0 }));
  const unassigned: string[] = [];
  // Takım başına az kişi düşen kategori önce yerleşir; kalabalık kategori oluşan puan farkını kapatır.
  for (const category of [...categories].sort((a, b) => rules.composition[a] - rules.composition[b])) {
    let pool = shuffle(players.filter((p) => p.category === category), random);
    if (rules.balanceByScore) pool = pool.sort((a, b) => b.score - a.score); // kararlı sıralama: eşit puanlar karışık kalır
    const slots = rules.teamCount * rules.composition[category];
    unassigned.push(...pool.slice(slots).map((p) => p.userId));
    for (let round = 0; round < rules.composition[category]; round++) {
      const band = pool.slice(round * rules.teamCount, (round + 1) * rules.teamCount);
      const order = shuffle(teams, random);
      if (rules.balanceByScore) { order.sort((a, b) => a.total - b.total); band.sort((a, b) => b.score - a.score); }
      band.forEach((player, i) => {
        order[i]!.members.push({ userId: player.userId, role: category });
        order[i]!.total += player.score;
      });
    }
  }
  return { teams: teams.map(({ name, members }) => ({ name, members })), unassigned };
}
