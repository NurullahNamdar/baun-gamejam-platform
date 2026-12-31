import type { ApplicationStatus, Category, EventRole, EventSettings, FieldType, PhaseType, ThemeLayout, ThemeTokens } from '@gj/shared';

export interface EventRef { eventId: string; slug: string; name: string; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'; year: number; roles: EventRole[] }
export interface CurrentUser { id: string; email: string; fullName: string; isSystemAdmin: boolean; hasPassword: boolean; emailVerified: boolean; mustChangePassword: boolean; csrfToken: string; events: EventRef[] }
export interface Phase { type: PhaseType; startsAt: string; endsAt: string }
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }

export interface EventCard { slug: string; name: string; year: number; status: 'PUBLISHED' | 'ARCHIVED'; summary: string; tokens: ThemeTokens; layout: ThemeLayout; coverFileId: string | null; participants: number; teams: number; games: number; jamTheme: string | null; phases: Phase[] }
export interface GameCard { id: string; slug: string; title: string; genre: string; engine: string; coverFileId: string | null; team: string; event: string; eventSlug: string; year: number; playable: boolean }
export interface Winner { place: number; title: string; slug: string; team: string; coverFileId: string | null }
export interface EventPage {
  event: { slug: string; name: string; year: number; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'; summary: string; descriptionMd: string; rulesMd: string; location: string; contactEmail: string };
  theme: { tokens: ThemeTokens; layout: ThemeLayout; logoFileId: string | null; coverFileId: string | null; version: number }; phases: Phase[]; quotas: { category: Category; capacity: number }[];
  faq: { question: string; answerMd: string }[]; sponsors: { name: string; url: string | null; tier: string; logoFileId: string | null }[];
  program: { id: string; title: string; descriptionMd: string; startsAt: string; endsAt: string; location: string; status: string; staff: string[] }[]; people: { name: string; role: EventRole; title: string | null; bio: string | null }[];
  jam: { revealAt: string | null; title: string | null; descriptionMd: string | null; deadline: string }; teams: { name: string; bio: string; logoFileId: string | null; members: { name: string; role: Category }[] }[]; games: GameCard[];
  results: { publishAt: string; published: boolean; awards: { name: string; source: 'JURY' | 'PUBLIC_VOTE' | 'MANUAL'; winners: Winner[] }[] };
  eligibility: { classYears: number[]; emailDomains: string[]; teamComposition: Record<Category, number>; attendancePercent: number };
  stats: { applications: number; participants: number; trainingHours: number; photos: number; teams: number; games: number };
}
export interface HomePage { featured: EventPage | null; others: EventCard[]; archive: EventCard[]; games: GameCard[]; totals: { events: number; games: number; participants: number } }
export interface GamePage {
  id: string; slug: string; title: string; descriptionMd: string; genre: string; engine: string; technologies: string[]; howToPlay: string; videoUrl: string | null; githubUrl: string | null; coverFileId: string | null; screenshotIds: string[];
  team: { name: string; bio: string; members: { name: string; role: Category; credit: string | null }[] }; event: { slug: string; name: string; year: number; status: string }; tokens: ThemeTokens; awards: { name: string; place: number; places: number }[]; versions: number;
  build: { id: string; versionNo: number; playUrl: string | null; hasDownload: boolean; downloadUrl: string | null } | null;
}
export interface FormField { key: string; label: string; type: FieldType; isRequired: boolean; options: string[] }
export interface ApplicationForm { event: { slug: string; name: string }; phase: Phase | null; isOpen: boolean; allowedEmailDomains: string[]; transcriptMaxMb: number; fields: FormField[]; departments: { id: string; name: string; faculty: string }[] }
export interface EventDetail { id: string; slug: string; name: string; year: number; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'; summary: string; descriptionMd: string; rulesMd: string; location: string; contactEmail: string; settings: EventSettings; phases: Phase[]; quotas: { category: Category; capacity: number; confirmedCount: number }[]; faq: { question: string; answerMd: string }[] }
export type { ApplicationStatus, Category, EventRole };
