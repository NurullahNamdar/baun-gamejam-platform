'use client';
import { rolesHavePermission, type EventPermission } from '@gj/shared';
import { useParams } from 'next/navigation';
import { createContext, useContext, type ReactNode } from 'react';
import { setCsrf } from '@/lib/api';
import type { CurrentUser } from '@/lib/types';

const Me = createContext<CurrentUser | null>(null);
export function MeProvider({ user, children }: { user: CurrentUser; children: ReactNode }) {
  setCsrf(user.csrfToken);
  return <Me.Provider value={user}>{children}</Me.Provider>;
}
export const useMe = () => useContext(Me)!;

/** Adres çubuğundaki etkinlik. can() yalnızca arayüzü sadeleştirir; asıl yetki her istekte API'de denetlenir. */
export function useEvent() {
  const { etkinlik } = useParams<{ etkinlik: string }>();
  const event = useMe().events.find((e) => e.slug === decodeURIComponent(etkinlik ?? ''));
  if (!event) throw new Error('Etkinlik bulunamadı');
  return { ...event, api: `/events/${event.slug}`, base: `/panel/${event.slug}`, archived: event.status === 'ARCHIVED', can: (p: EventPermission) => rolesHavePermission(event.roles, p) };
}
