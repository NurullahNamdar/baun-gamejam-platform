import { DEFAULT_LAYOUT, DEFAULT_THEME, defaultEventSettings } from '@gj/shared';
import type { Executor } from '../../db/client.js';
import {
  awardCategories, certificateTemplates, creativeDefs, eventPhases, eventThemes, faqItems, feeTariffs, formFields, juryCriteria, quotas, reviewCriteria,
} from '../../db/schema/index.js';

const DAY = 86_400_000;

export interface EventDates {
  application: [Date, Date];
  training: [Date, Date];
  jam: [Date, Date];
  results: [Date, Date];
}

export function datesFrom(start: Date): EventDates {
  const day = (n: number) => new Date(start.getTime() + n * DAY);
  return { application: [day(0), day(14)], training: [day(21), day(42)], jam: [day(43), day(46)], results: [day(50), day(80)] };
}

export const settingsFor = (d: EventDates) =>
  defaultEventSettings({ creativeDeadline: d.training[1], submissionDeadline: d.jam[1], resultsAt: d.results[0] });

/** Yeni etkinliğin başlangıç yapılandırması. Hepsi veritabanına yazılır ve panelden değiştirilebilir. */
export async function insertDefaults(tx: Executor, eventId: string, dates: EventDates, createdBy: string | null): Promise<void> {
  await tx.insert(eventPhases).values([
    { eventId, type: 'APPLICATION', startsAt: dates.application[0], endsAt: dates.application[1] },
    { eventId, type: 'TRAINING', startsAt: dates.training[0], endsAt: dates.training[1] },
    { eventId, type: 'JAM', startsAt: dates.jam[0], endsAt: dates.jam[1] },
    { eventId, type: 'RESULTS', startsAt: dates.results[0], endsAt: dates.results[1] },
  ]);
  await tx.insert(quotas).values([{ eventId, category: 'PROGRAMMER', capacity: 16 }, { eventId, category: 'DESIGNER', capacity: 8 }]);
  await tx.insert(formFields).values([
    { eventId, key: 'deneyim', label: 'Önceki oyun geliştirme deneyimi', type: 'TEXTAREA', sortOrder: 1 },
    { eventId, key: 'teknolojiler', label: 'Bilinen teknoloji ve araçlar', type: 'MULTISELECT', options: ['Unity', 'Unreal Engine', 'Godot', 'Blender', 'C#', 'C++', 'JavaScript', 'Photoshop', 'Aseprite'], sortOrder: 2 },
    { eventId, key: 'motivasyon', label: 'Katılım motivasyonu', type: 'TEXTAREA', isRequired: true, sortOrder: 3 },
  ]);
  await tx.insert(reviewCriteria).values([
    { eventId, name: 'Transkript', weight: 30, sortOrder: 1 }, { eventId, name: 'GitHub', weight: 25, sortOrder: 2 },
    { eventId, name: 'Portfolyo', weight: 25, sortOrder: 3 }, { eventId, name: 'Motivasyon', weight: 20, sortOrder: 4 },
  ]);
  await tx.insert(juryCriteria).values([
    { eventId, name: 'Oynanış', weight: 35, sortOrder: 1 }, { eventId, name: 'Temaya uygunluk', weight: 25, sortOrder: 2 },
    { eventId, name: 'Görsel ve ses', weight: 25, sortOrder: 3 }, { eventId, name: 'Teknik kalite', weight: 15, sortOrder: 4 },
  ]);
  await tx.insert(creativeDefs).values([
    { eventId, label: 'Kavram', type: 'CONCEPT', count: 2, sortOrder: 1 }, { eventId, label: 'Renk', type: 'COLOR', count: 2, sortOrder: 2 },
    { eventId, label: 'Cümle', type: 'SENTENCE', count: 1, sortOrder: 3 },
  ]);
  await tx.insert(awardCategories).values([
    { eventId, name: 'Jüri ödülleri', source: 'JURY', places: 3, sortOrder: 1 }, { eventId, name: 'Halkın favorisi', source: 'PUBLIC_VOTE', places: 1, sortOrder: 2 },
    { eventId, name: 'En iyi görsel tasarım', source: 'MANUAL', places: 1, sortOrder: 3 },
  ]);
  await tx.insert(feeTariffs).values([{ eventId, role: 'INSTRUCTOR', hourlyRateKurus: 75_000 }, { eventId, role: 'ASSISTANT', hourlyRateKurus: 35_000 }]);
  await tx.insert(certificateTemplates).values([
    { eventId, type: 'PARTICIPANT', title: 'Katılım Belgesi', body: '{{etkinlik}} kapsamındaki eğitim kampını ve Game Jam’i başarıyla tamamlamıştır.', signatory: 'Etkinlik Organizatörü', minAttendance: 80 },
    { eventId, type: 'INSTRUCTOR', title: 'Teşekkür Belgesi', body: '{{etkinlik}} kapsamında eğitmen olarak katkı sağlamıştır.', signatory: 'Etkinlik Organizatörü' },
    { eventId, type: 'ASSISTANT', title: 'Teşekkür Belgesi', body: '{{etkinlik}} kapsamında yardımcı eğitmen olarak katkı sağlamıştır.', signatory: 'Etkinlik Organizatörü' },
    { eventId, type: 'JURY', title: 'Teşekkür Belgesi', body: '{{etkinlik}} kapsamında jüri üyesi olarak görev almıştır.', signatory: 'Etkinlik Organizatörü' },
    { eventId, type: 'AWARD', title: 'Ödül Belgesi', body: '{{etkinlik}} kapsamında “{{oyun}}” oyunuyla {{odul}} kazanmıştır.', signatory: 'Etkinlik Organizatörü' },
  ]);
  await tx.insert(faqItems).values([
    { eventId, question: 'Takımı kendim mi kuruyorum?', answerMd: 'Hayır. Takımlar, kurallara uygun ve dengeli biçimde sistem tarafından oluşturulur. Organizatör gerekçesini yazarak değişiklik yapabilir.', sortOrder: 1 },
    { eventId, question: 'Başvurumu sonradan güncelleyebilir miyim?', answerMd: 'Evet, başvuru süresi bitene kadar.', sortOrder: 2 },
    { eventId, question: 'Kampa devam zorunlu mu?', answerMd: 'Evet. Devam koşulunu karşılamayanlar katılım belgesi alamaz.', sortOrder: 3 },
  ]);
  await tx.insert(eventThemes).values({ eventId, version: 1, tokens: DEFAULT_THEME, layout: DEFAULT_LAYOUT, createdBy });
}
