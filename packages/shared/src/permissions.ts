import type { EventRole } from './enums.js';

/** docs/03-yetki-matrisi.md belgesinin kod karşılığı. İkisi birlikte güncellenir. */
export const GLOBAL_PERMISSIONS = ['user.manage', 'event.create', 'membership.assign', 'report.global', 'audit.global'] as const;
export type GlobalPermission = (typeof GLOBAL_PERMISSIONS)[number];

const ORGANIZER = [
  'event.manage', 'event.publish', 'membership.manage', 'theme.manage',
  'application.list', 'application.config', 'application.review', 'transcript.read', 'selection.manage', 'invitation.manage',
  'training.view', 'training.manage', 'material.manage', 'material.read', 'training.answer',
  'attendance.open', 'attendance.manage', 'attendance.report', 'duration.approve', 'tariff.manage', 'payout.self', 'payout.manage',
  'creative.manage', 'team.manage', 'support.handle', 'jam.theme.read', 'jam.manage', 'game.monitor', 'game.publish',
  'jury.manage', 'jury.monitor', 'results.manage',
  'announcement.manage', 'media.post', 'media.view', 'media.moderate',
  'certificate.manage', 'certificate.self', 'org.manage', 'report.view', 'audit.read',
] as const;
const TRAINER = [
  'training.view', 'material.manage', 'material.read', 'training.answer', 'attendance.open', 'attendance.manage',
  'duration.submit', 'payout.self', 'support.handle', 'media.post', 'media.view', 'certificate.self',
] as const;
const JURY = ['training.view', 'jury.evaluate', 'media.post', 'media.view', 'certificate.self'] as const;
const PARTICIPANT = [
  'training.view', 'material.read', 'training.participate', 'attendance.checkin', 'attendance.self',
  'creative.self', 'creative.team', 'team.workspace', 'support.create', 'game.submit',
  'media.post', 'media.view', 'certificate.self',
] as const;

export type EventPermission =
  | (typeof ORGANIZER)[number] | (typeof TRAINER)[number] | (typeof JURY)[number] | (typeof PARTICIPANT)[number];

/** INSTRUCTOR ve ASSISTANT için "atandığı eğitim" sınırı servis katmanındaki politikada uygulanır. */
export const ROLE_PERMISSIONS: Record<EventRole, readonly EventPermission[]> = {
  ORGANIZER, INSTRUCTOR: TRAINER, ASSISTANT: TRAINER, JURY, PARTICIPANT,
};

export const EVENT_PERMISSIONS: readonly EventPermission[] = [
  ...new Set(Object.values(ROLE_PERMISSIONS).flat()),
];

export function rolesHavePermission(roles: readonly EventRole[], permission: EventPermission): boolean {
  return roles.some((role) => ROLE_PERMISSIONS[role].includes(permission));
}
