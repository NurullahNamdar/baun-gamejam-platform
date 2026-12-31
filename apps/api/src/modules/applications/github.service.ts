import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { log } from '../../common/logger.js';
import type { Config } from '../../config.js';
import type { Database } from '../../db/client.js';
import { githubCache } from '../../db/schema/index.js';
import { CONFIG, DB } from '../../infra/tokens.js';

const User = z.object({ name: z.string().nullable(), public_repos: z.number(), followers: z.number() });
const Repos = z.array(z.object({ name: z.string(), description: z.string().nullable(), language: z.string().nullable(), stargazers_count: z.number(), html_url: z.string(), fork: z.boolean() }));
const FRESH_MS = 6 * 60 * 60 * 1000;
const TIMEOUT_MS = 4000;

export type GithubResult =
  | { status: 'fresh' | 'stale'; fetchedAt: Date; data: typeof githubCache.$inferSelect['data'] }
  | { status: 'not_found' | 'unavailable' };

/** GitHub yanıt vermezse değerlendirme durmaz: önbellekteki veri "eski" işaretiyle döner (AT-21). */
@Injectable()
export class GithubService {
  private failures = 0;
  private openUntil = 0;

  constructor(@Inject(DB) private readonly db: Database, @Inject(CONFIG) private readonly config: Config) {}

  async profile(username: string): Promise<GithubResult> {
    const key = username.toLowerCase();
    const [cached] = await this.db.select().from(githubCache).where(eq(githubCache.username, key));
    if (cached && Date.now() - cached.fetchedAt.getTime() < FRESH_MS) return { status: 'fresh', fetchedAt: cached.fetchedAt, data: cached.data };
    const fallback = (): GithubResult => (cached ? { status: 'stale', fetchedAt: cached.fetchedAt, data: cached.data } : { status: 'unavailable' });
    if (Date.now() < this.openUntil) return fallback(); // devre açık: art arda hatadan sonra 2 dakika istek atılmaz

    try {
      const user = await this.get(`/users/${encodeURIComponent(key)}`, User);
      if (!user) return { status: 'not_found' };
      const repos = (await this.get(`/users/${encodeURIComponent(key)}/repos?sort=updated&per_page=30`, Repos)) ?? [];
      const data = {
        name: user.name, publicRepos: user.public_repos, followers: user.followers,
        repos: repos.filter((r) => !r.fork).sort((a, b) => b.stargazers_count - a.stargazers_count).slice(0, 6)
          .map((r) => ({ name: r.name, description: r.description, language: r.language, stars: r.stargazers_count, url: r.html_url })),
      };
      const fetchedAt = new Date();
      await this.db.insert(githubCache).values({ username: key, data, fetchedAt }).onConflictDoUpdate({ target: githubCache.username, set: { data, fetchedAt } });
      this.failures = 0;
      return { status: 'fresh', fetchedAt, data };
    } catch (error) {
      if (++this.failures >= 3) { this.openUntil = Date.now() + 2 * 60_000; this.failures = 0; }
      log('warn', 'github.unavailable', { reason: error instanceof Error ? error.name : 'unknown' });
      return fallback();
    }
  }

  private async get<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
    const res = await fetch(`${this.config.GITHUB_API_URL}${path}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'baun-gamejam', ...(this.config.GITHUB_TOKEN && { authorization: `Bearer ${this.config.GITHUB_TOKEN}` }) },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    return schema.parse(await res.json());
  }
}
