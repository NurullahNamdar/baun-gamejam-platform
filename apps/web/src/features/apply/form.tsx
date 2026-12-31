'use client';
import type { Category } from '@gj/shared';
import { useState } from 'react';
import { setCsrf, upload } from '@/lib/api';
import type { ApplicationForm, FormField } from '@/lib/types';
import { Button, Check, Choices, FileInput, FormError, Input, Select, Textarea, useSubmit } from '@/ui';

export interface ApplicationValues { fullName: string; studentNo: string; phone: string; departmentId: string; classYear: number | string; gpa: number | string; category: Category; githubUsername: string | null; portfolioUrl: string | null; answers: Record<string, string | string[] | number> }

function Answer({ field, value, error, onChange }: { field: FormField; value: string | string[] | number | undefined; error?: string; onChange: (v: string | string[] | number) => void }) {
  const base = { label: field.label, required: field.isRequired, error };
  if (field.type === 'MULTISELECT') {
    const selected = Array.isArray(value) ? value : [];
    return <fieldset className="sm:col-span-2"><legend className="text-sm font-semibold">{field.label}{field.isRequired && <span className="text-danger" aria-hidden> *</span>}</legend><div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">{field.options.map((o) => <Check key={o} label={o} checked={selected.includes(o)} onChange={(e) => onChange(e.target.checked ? [...selected, o] : selected.filter((x) => x !== o))} />)}</div>{error && <p role="alert" className="text-[13px] font-medium text-danger">{error}</p>}</fieldset>;
  }
  if (field.type === 'SELECT') return <Select {...base} placeholder="Seçin" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} options={field.options.map((o) => ({ value: o, label: o }))} />;
  if (field.type === 'TEXTAREA') return <Textarea {...base} className="sm:col-span-2" maxLength={3000} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  return <Input {...base} type={field.type === 'URL' ? 'url' : field.type === 'NUMBER' ? 'number' : 'text'} value={String(value ?? '')} onChange={(e) => onChange(field.type === 'NUMBER' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />;
}

/** Yeni başvuru ve düzenleme aynı formu kullanır. Transkript düzenlemede yalnızca değiştirilmek istenirse seçilir. */
export function ApplyForm({ form, initial, csrf, path, method, submitLabel, onDone }: { form: ApplicationForm; initial: ApplicationValues; csrf: string; path: string; method: 'POST' | 'PUT'; submitLabel: string; onDone: (result: { id: string } | undefined) => void }) {
  const [v, set] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const submit = useSubmit();
  const { fields: errors } = submit;
  const patch = (p: Partial<ApplicationValues>) => set((x) => ({ ...x, ...p }));
  const tooBig = file && file.size > form.transcriptMaxMb * 1024 * 1024;
  return (
    <form className="space-y-9" onSubmit={async (e) => {
      e.preventDefault();
      if (tooBig) return;
      setCsrf(csrf);
      const body = new FormData();
      body.set('data', JSON.stringify({ ...v, classYear: Number(v.classYear), gpa: v.gpa === '' ? undefined : Number(String(v.gpa).replace(',', '.')) }));
      if (file) body.set('transcript', file);
      let result: { id: string } | undefined;
      const ok = await submit.run(async () => { result = await upload<{ id: string } | undefined>(path, body, setPercent, method); });
      setPercent(null);
      if (ok) onDone(result); else requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    }}>
      <fieldset className="grid gap-5 sm:grid-cols-2"><legend className="mb-4 font-heading text-xl font-bold">Kişisel bilgiler</legend>
        <Input label="Ad soyad" required minLength={3} autoComplete="name" value={v.fullName} onChange={(e) => patch({ fullName: e.target.value })} error={errors.fullName} />
        <Input label="Telefon" required type="tel" autoComplete="tel" placeholder="05xx xxx xx xx" value={v.phone} onChange={(e) => patch({ phone: e.target.value })} error={errors.phone} hint="Yalnızca organizatörler görür." />
      </fieldset>
      <fieldset className="grid gap-5 sm:grid-cols-2"><legend className="mb-4 font-heading text-xl font-bold">Öğrenim bilgileri</legend>
        <Input label="Öğrenci numarası" required inputMode="numeric" pattern="\d{9,12}" value={v.studentNo} onChange={(e) => patch({ studentNo: e.target.value })} error={errors.studentNo} hint="E-posta adresindeki numarayla aynı olmalı." />
        <Select label="Bölüm" required placeholder="Bölüm seçin" value={v.departmentId} onChange={(e) => patch({ departmentId: e.target.value })} error={errors.departmentId} options={form.departments.map((d) => ({ value: d.id, label: d.name, group: d.faculty }))} />
        <Select label="Sınıf" required placeholder="Sınıf seçin" value={String(v.classYear)} onChange={(e) => patch({ classYear: e.target.value })} error={errors.classYear} options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `${n}. sınıf` }))} />
        <Input label="Genel not ortalaması" required inputMode="decimal" placeholder="3,20" pattern="[0-4]([.,]\d{1,2})?" value={v.gpa} onChange={(e) => patch({ gpa: e.target.value })} error={errors.gpa} hint="4 üzerinden." />
        <FileInput className="sm:col-span-2" label="Transkript (PDF)" required={method === 'POST'} accept="application/pdf,.pdf" file={file} onFile={setFile} percent={percent} error={tooBig ? `Dosya en fazla ${form.transcriptMaxMb} MB olabilir.` : errors.transcript ?? errors.file} hint={method === 'PUT' ? 'Yeni dosya seçmezsen mevcut transkriptin kalır.' : `En fazla ${form.transcriptMaxMb} MB. Yalnızca organizatörler açabilir, sonuçlardan sonra saklama süresi dolunca silinir.`} />
      </fieldset>
      <div className="space-y-5"><h2 className="font-heading text-xl font-bold">Takımdaki rolün</h2>
        <Choices label="Kategori" value={v.category} onChange={(category) => patch({ category })} options={[{ value: 'PROGRAMMER', label: 'Programcı', hint: 'Oynanış, sistemler, araçlar' }, { value: 'DESIGNER', label: 'Tasarımcı', hint: 'Görsel, ses, arayüz, seviye' }]} />
        <div className="grid gap-5 sm:grid-cols-2"><Input label="GitHub kullanıcı adı" value={v.githubUsername ?? ''} onChange={(e) => patch({ githubUsername: e.target.value })} error={errors.githubUsername} hint="Varsa açık projelerin değerlendirmede görünür." /><Input label="Portfolyo bağlantısı" type="url" placeholder="https://" value={v.portfolioUrl ?? ''} onChange={(e) => patch({ portfolioUrl: e.target.value })} error={errors.portfolioUrl} /></div>
      </div>
      {form.fields.length > 0 && <fieldset className="grid gap-5 sm:grid-cols-2"><legend className="mb-4 font-heading text-xl font-bold">Etkinlik soruları</legend>{form.fields.map((f) => <Answer key={f.key} field={f} value={v.answers[f.key]} error={errors[`answers.${f.key}`]} onChange={(value) => patch({ answers: { ...v.answers, [f.key]: value } })} />)}</fieldset>}
      <FormError>{submit.error}</FormError>
      <Button type="submit" size="lg" className="w-full sm:w-auto" pending={submit.pending}>{submit.pending && percent !== null && percent < 100 ? `Yükleniyor %${percent}` : submitLabel}</Button>
    </form>
  );
}
