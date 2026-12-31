/** Veritabanı enum'ları, API ve arayüz aynı listeleri kullanır. */
export const EVENT_STATUS = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export const PHASE_TYPE = ['APPLICATION', 'TRAINING', 'JAM', 'RESULTS'] as const;
export const THEME_STATUS = ['DRAFT', 'PUBLISHED', 'FROZEN', 'SUPERSEDED'] as const;
export const EVENT_ROLE = ['ORGANIZER', 'INSTRUCTOR', 'ASSISTANT', 'JURY', 'PARTICIPANT'] as const;
export const TOKEN_PURPOSE = ['EMAIL_VERIFY', 'ACTIVATION', 'PASSWORD_RESET'] as const;
export const FILE_BUCKET = ['PRIVATE', 'PUBLIC', 'GAMES'] as const;
export const CATEGORY = ['PROGRAMMER', 'DESIGNER'] as const;
export const FIELD_TYPE = ['TEXT', 'TEXTAREA', 'URL', 'SELECT', 'MULTISELECT', 'NUMBER'] as const;
export const APPLICATION_STATUS = [
  'SUBMITTED', 'WITHDRAWN', 'SELECTED', 'WAITLISTED', 'REJECTED', 'CONFIRMED', 'DECLINED',
] as const;
export const REVIEW_STATUS = ['DRAFT', 'SUBMITTED'] as const;
export const SELECTION_LIST = ['PRIMARY', 'WAITLIST', 'REJECTED'] as const;
export const INVITATION_STATUS = ['SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED'] as const;
export const OUTBOX_STATUS = ['PENDING', 'SENDING', 'SENT', 'FAILED'] as const;
export const SESSION_STATUS = ['SCHEDULED', 'CHANGED', 'CANCELLED', 'COMPLETED'] as const;
export const STAFF_ROLE = ['INSTRUCTOR', 'ASSISTANT'] as const;
export const DURATION_STATUS = ['NOT_SUBMITTED', 'SUBMITTED', 'APPROVED'] as const;
export const MATERIAL_TYPE = ['NOTE', 'SLIDE', 'PDF', 'SOURCE', 'VIDEO', 'LINK'] as const;
export const ATTENDANCE_STATUS = ['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as const;
export const ATTENDANCE_METHOD = ['QR', 'MANUAL'] as const;
export const PAYOUT_STATUS = ['PENDING_PAYMENT', 'APPROVED', 'PAID'] as const;
export const CREATIVE_TYPE = ['CONCEPT', 'COLOR', 'SENTENCE', 'TEXT'] as const;
export const RUN_STATUS = ['PREVIEW', 'COMMITTED', 'DISCARDED'] as const;
export const TEAM_CHANGE_ACTION = ['ADD', 'REMOVE', 'MOVE'] as const;
export const TASK_STATUS = ['TODO', 'DOING', 'DONE'] as const;
export const TICKET_STATUS = ['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const;
export const GAME_STATUS = ['DRAFT', 'PENDING_APPROVAL', 'PUBLISHED'] as const;
export const AWARD_SOURCE = ['JURY', 'PUBLIC_VOTE', 'MANUAL'] as const;
export const MEDIA_KIND = ['PHOTO', 'VIDEO'] as const;
export const VISIBILITY = ['PUBLIC', 'EVENT'] as const;
export const MODERATION = ['VISIBLE', 'HIDDEN', 'REMOVED'] as const;
export const REPORT_STATUS = ['OPEN', 'ACTIONED', 'DISMISSED'] as const;
export const CERTIFICATE_TYPE = ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT', 'JURY', 'AWARD'] as const;
export const CERTIFICATE_STATUS = ['VALID', 'REVOKED'] as const;
export const SUPPORT_KIND = ['CASH', 'IN_KIND'] as const;
export const BUDGET_DIRECTION = ['INCOME', 'EXPENSE'] as const;
export const JOB_STATUS = ['PENDING', 'RUNNING', 'DONE', 'FAILED'] as const;

export type EventStatus = (typeof EVENT_STATUS)[number];
export type PhaseType = (typeof PHASE_TYPE)[number];
export type EventRole = (typeof EVENT_ROLE)[number];
export type Category = (typeof CATEGORY)[number];
export type ApplicationStatus = (typeof APPLICATION_STATUS)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUS)[number];
export type FieldType = (typeof FIELD_TYPE)[number];
export type FileBucket = (typeof FILE_BUCKET)[number];

export const LABELS = {
  eventStatus: { DRAFT: 'Taslak', PUBLISHED: 'Yayında', ARCHIVED: 'Arşiv' },
  phase: { APPLICATION: 'Başvuru', TRAINING: 'Eğitim kampı', JAM: 'Game Jam', RESULTS: 'Sonuçlar' },
  role: {
    ORGANIZER: 'Organizatör', INSTRUCTOR: 'Eğitmen', ASSISTANT: 'Yardımcı eğitmen', JURY: 'Jüri', PARTICIPANT: 'Katılımcı',
  },
  category: { PROGRAMMER: 'Programcı', DESIGNER: 'Tasarımcı' },
  application: {
    SUBMITTED: 'Değerlendiriliyor', WITHDRAWN: 'Geri çekildi', SELECTED: 'Asil', WAITLISTED: 'Yedek',
    REJECTED: 'Reddedildi', CONFIRMED: 'Katılım onaylandı', DECLINED: 'Katılmıyor',
  },
  attendance: { PRESENT: 'Katıldı', LATE: 'Geç kaldı', EXCUSED: 'Mazeretli', ABSENT: 'Mazeretsiz' },
  payout: { PENDING_PAYMENT: 'Ödeme bekliyor', APPROVED: 'Onaylandı', PAID: 'Ödendi' },
  game: { DRAFT: 'Taslak', PENDING_APPROVAL: 'Onay bekliyor', PUBLISHED: 'Yayında' },
  certificate: {
    PARTICIPANT: 'Katılım belgesi', INSTRUCTOR: 'Eğitmen belgesi', ASSISTANT: 'Yardımcı eğitmen belgesi',
    JURY: 'Jüri belgesi', AWARD: 'Ödül belgesi',
  },
} as const;
