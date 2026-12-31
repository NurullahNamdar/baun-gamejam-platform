import { EVENT_ROLE, rolesHavePermission } from '@gj/shared';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCESS, type Access } from '../dist/common/http.js';
import { Harness, type Client } from './harness.js';

/**
 * Bütün uç noktaları Nest'in kendi rota listesinden okur; yeni eklenen bir uç nokta testi güncellemeden kapsama girer.
 * Her rota oturumsuz, etkinlik dışından ve beş rolün her biriyle çağrılır.
 */
const h = new Harness();
interface Route { method: string; path: string; access: Access; name: string }
const routes: Route[] = [];
beforeAll(async () => {
  await h.start();
  for (const module of h.app.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      if (!metatype) continue;
      const prefix = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
      for (const key of Object.getOwnPropertyNames(metatype.prototype)) {
        const handler = (metatype.prototype as Record<string, object>)[key]!;
        const path = key === 'constructor' ? undefined : Reflect.getMetadata(PATH_METADATA, handler);
        if (path === undefined) continue;
        routes.push({
          name: `${metatype.name}.${key}`, method: RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)]!, path: `/${prefix}/${path}`.replace(/\/+/g, '/').replace(/\/$/, ''),
          access: Reflect.getMetadata(ACCESS, handler) ?? { kind: 'user' },
        });
      }
    }
  }
});
afterAll(() => h.stop());

const ID = '00000000-0000-4000-8000-000000000000';
const fill = (path: string, event: string) => path.replace(':event', event).replace(/:slug/, 'olmayan').replace(/:\w+/g, ID);
const call = (c: Client, r: Route, event: string) => c.request(r.method, fill(r.path, event), r.method === 'GET' ? undefined : {});

describe('Yetki matrisi: bütün uç noktalar', () => {
  it('herkese açık uç noktalar yalnızca bilinen listedekilerdir', () => {
    expect(routes.length).toBeGreaterThan(150);
    expect(routes.filter((r) => r.access.kind === 'public').map((r) => `${r.method} ${r.path}`).sort()).toMatchSnapshot();
  });

  it('oturumsuz istek, herkese açık olmayan hiçbir uç noktaya ulaşamaz', async () => {
    const event = await h.event('JAM');
    const open: string[] = [];
    for (const r of routes) if (r.access.kind !== 'public' && (await call(h.anonymous(), r, event.id)).status !== 401) open.push(r.name);
    expect(open).toEqual([]);
  });

  it('etkinlikte rolü olmayan kullanıcı ve yalnızca başka etkinliğin organizatörü olan kişi 404 alır', async () => {
    const [event, other] = [await h.event('JAM'), await h.event('JAM')];
    const wrong: string[] = [];
    for (const client of [await h.as(await h.user()), await h.member(other.id, 'ORGANIZER')]) {
      for (const r of routes) if (r.access.kind === 'event' && (await call(client, r, event.id)).status !== 404) wrong.push(r.name);
    }
    expect(wrong).toEqual([]);
  });

  it('her rol, izin listesinde olmayan bütün uç noktalarda 403 alır; izinli olanda 403 almaz', async () => {
    const event = await h.event('JAM');
    const wrong: string[] = [];
    for (const role of EVENT_ROLE) {
      const client = await h.member(event.id, role);
      for (const r of routes) {
        const { access } = r;
        if (access.kind === 'global' && (await call(client, r, event.id)).status !== 403) wrong.push(`${role} ${r.name}`);
        if (access.kind !== 'event' || access.anyOf.some((p) => rolesHavePermission([role], p))) continue;
        if ((await call(client, r, event.id)).status !== 403) wrong.push(`${role} ${r.name}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('arşivlenmiş etkinlikte yazma uç noktaları organizatöre de kapalıdır', async () => {
    const event = await h.event('RESULTS', 'ARCHIVED');
    const organizer = await h.member(event.id, 'ORGANIZER');
    const wrong: string[] = [];
    for (const r of routes) {
      if (r.access.kind !== 'event' || r.access.allowArchived || r.method === 'GET' || !r.access.anyOf.some((p) => rolesHavePermission(['ORGANIZER'], p))) continue;
      if ((await call(organizer, r, event.id)).body.code !== 'EVENT_ARCHIVED') wrong.push(r.name);
    }
    expect(wrong).toEqual([]);
  });

  it('CSRF belirteci olmadan hiçbir yazma uç noktası çalışmaz', async () => {
    const event = await h.event('JAM');
    const organizer = await h.member(event.id, 'ORGANIZER');
    const wrong: string[] = [];
    for (const r of routes) {
      if (r.method === 'GET' || r.access.kind === 'public') continue;
      if ((await organizer.request(r.method, fill(r.path, event.id), {}, { 'x-csrf-token': 'yanlis' })).body.code !== 'CSRF') wrong.push(r.name);
    }
    expect(wrong).toEqual([]);
  });
});
