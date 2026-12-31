import { ThemeTokens } from '@gj/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_ACCOUNTS } from '../dist/demo/accounts.js';
import { THEMES } from '../dist/demo/content.js';
import { resetDemo } from '../dist/demo/seed.js';
import { Harness } from './harness.js';

const h = new Harness();
beforeAll(async () => { await h.start({ DEMO_MODE: 'true', DEMO_PASSWORD: 'sentetik-parola' }); await resetDemo(h.db, h.config); }, 120_000);
afterAll(() => h.stop());

describe('Demo verisi', () => {
  it('üç farklı aşamada etkinlik ve arşiv vardır; bütün temalar kontrast kuralını geçer', async () => {
    const home = (await h.anonymous().request('GET', '/public/home')).body;
    expect(home.featured.event.slug).toBe('baun-game-jam-2027');
    expect(home.others).toHaveLength(2);
    expect(home.archive).toHaveLength(2);
    for (const t of Object.values(THEMES)) expect(ThemeTokens.safeParse(t.tokens).success).toBe(true);
  });

  it('altı demo rolü tek tıkla giriş yapar; ortak hesabın parolası değiştirilemez', async () => {
    for (const { key } of DEMO_ACCOUNTS) {
      const res = await h.anonymous().request('POST', '/auth/demo', { key });
      expect(res.status).toBe(200);
      const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
      const auth = { cookie, 'x-csrf-token': res.body.csrfToken };
      expect((await h.anonymous().request('GET', '/auth/me', undefined, auth)).body.user.fullName).toBeTruthy();
      expect((await h.anonymous().request('POST', '/auth/change-password', { current: 'sentetik-parola', next: 'baska-parola-1' }, auth)).body.code).toBe('CONFLICT');
    }
    await h.anonymous().request('POST', '/auth/forgot', { email: 'yonetici@gamejam.test' });
    expect((await h.anonymous().request('GET', '/demo/mails?email=yonetici@gamejam.test')).body).toEqual([]);
  });

  it('kayıtlar kendi içinde tutarlıdır ve ikinci sıfırlama aynı sayıda kayıt üretir', async () => {
    const check = async () => (await h.db.execute(sql`select (select count(*)::int from quotas q where q.confirmed_count <> (select count(*) from applications a where a.event_id = q.event_id and a.category = q.category and a.status = 'CONFIRMED')) as "badQuota",
      (select count(*)::int from team_members m where not exists (select 1 from memberships x where x.event_id = m.event_id and x.user_id = m.user_id and x.role = 'PARTICIPANT')) as "strangers",
      (select count(*)::int from public_votes v join team_members m on m.user_id = v.voter_id join games g on g.id = v.game_id and g.team_id = m.team_id) as "ownVotes",
      (select count(*)::int from users) as users, (select count(*)::int from certificates) as certificates, (select count(*)::int from games) as games`)).rows[0]!;
    const first = await check();
    expect(first).toMatchObject({ badQuota: 0, strangers: 0, ownVotes: 0 });
    await resetDemo(h.db, h.config);
    expect(await check()).toEqual(first);
  }, 60_000);
});
