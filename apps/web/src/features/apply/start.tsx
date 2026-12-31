'use client';
import { useRouter } from 'next/navigation';
import { useApi } from '@/lib/providers';
import type { ApplicationForm, CurrentUser } from '@/lib/types';
import { ButtonLink, Skeleton } from '@/ui';
import { ApplyForm } from './form';

interface Profile { fullName: string; phone: string | null; studentNo: string | null; departmentId: string | null; classYear: number | null; githubUsername: string | null; portfolioUrl: string | null }

export function ApplyStart({ form, user }: { form: ApplicationForm; user: CurrentUser }) {
  const router = useRouter();
  const mine = useApi<{ id: string; slug: string }[]>('/me/applications');
  const profile = useApi<Profile>('/me/profile');
  if (!mine.data || !profile.data) return <Skeleton rows={6} />;
  const existing = mine.data.find((a) => a.slug === form.event.slug);
  if (existing) return <div className="space-y-4"><p className="text-lg">Bu etkinliğe zaten başvurdun. Başvurunu panelinden takip edebilir, süre bitene kadar güncelleyebilirsin.</p><ButtonLink href={`/panel/basvurularim/${existing.id}`}>Başvuruma git</ButtonLink></div>;
  const p = profile.data;
  return <ApplyForm form={form} csrf={user.csrfToken} path={`/apply/${form.event.slug}`} method="POST" submitLabel="Başvurumu gönder" onDone={(r) => router.push(`/panel/basvurularim/${r!.id}?yeni=1`)} initial={{ fullName: p.fullName, phone: p.phone ?? '', studentNo: p.studentNo ?? user.email.split('@')[0]!, departmentId: p.departmentId ?? '', classYear: p.classYear ?? '', gpa: '', category: 'PROGRAMMER', githubUsername: p.githubUsername, portfolioUrl: p.portfolioUrl, answers: {} }} />;
}
