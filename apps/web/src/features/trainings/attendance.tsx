'use client';
import { LABELS, type AttendanceStatus } from '@gj/shared';
import { Camera, CircleCheck, CircleX, Maximize2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { dateTime, number, time } from '@/lib/format';
import { useApi, useRefresh } from '@/lib/providers';
import { Badge, Bar, Button, ButtonAnchor, ButtonLink, Card, Empty, Failure, FormError, Input, PageHead, Select, Skeleton, Table, useSubmit } from '@/ui';
import { useEvent } from '../panel/context';
import { Load } from '../panel/query';
import { AttendanceBadge } from '../panel/status';

interface Qr { open: boolean; checkedIn: number; closesAt?: string; refreshMs?: number; svg?: string }

/** Projeksiyona yansıtılan ekran: kod süresi dolmadan kendiliğinden yenilenir, eski ekran görüntüsü işe yaramaz. */
export function QrScreen({ id }: { id: string }) {
  const event = useEvent(), form = useSubmit(), refresh = useRefresh();
  const path = `${event.api}/trainings/${id}/qr`;
  const box = useRef<HTMLDivElement>(null);
  const [every, setEvery] = useState(5000);
  const { data, error, refetch } = useApi<Qr>(path, { every });
  useEffect(() => { if (data?.refreshMs) setEvery(data.refreshMs); }, [data?.refreshMs]);
  if (error) return <Failure error={error} onRetry={() => void refetch()} />;
  if (!data) return <Skeleton rows={5} />;
  const open = (minutes: number) => form.run(() => api(path, { body: { minutes } })).then((ok) => { if (ok) void refresh(path); });
  return (
    <>
      <PageHead crumb={<Link href={`${event.base}/egitimler/${id}`} className="hover:underline">Oturuma dön</Link>} title="QR yoklama" actions={data.open && <Button variant="secondary" onClick={() => void box.current?.requestFullscreen()}><Maximize2 className="size-4" aria-hidden />Tam ekran</Button>} />
      <FormError>{form.error}</FormError>
      {data.open ? (
        <div ref={box} className="grid items-center justify-items-center gap-8 rounded-[24px] border bg-surface p-6 text-text lg:grid-cols-[auto_1fr] lg:p-10">
          <div className="w-[min(78vw,440px)] rounded-2xl bg-white p-4 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label="Yoklama QR kodu" dangerouslySetInnerHTML={{ __html: data.svg! }} />
          <div className="space-y-5 text-center lg:text-left"><p className="font-heading text-3xl font-bold">Telefon kameranla okut</p><p className="text-lg text-muted">Kod sürekli yenilenir; ekran görüntüsü kısa sürede geçersiz olur.</p><p><span className="font-pixel text-7xl leading-none text-link">{data.checkedIn}</span><span className="ml-3 text-lg text-muted">kişi yoklama verdi</span></p><p className="text-muted">Yoklama {time(data.closesAt!)} saatinde kapanacak.</p><div className="flex flex-wrap justify-center gap-2.5 lg:justify-start"><Button variant="secondary" pending={form.pending} onClick={() => void open(15)}>15 dakika daha</Button></div></div>
        </div>
      ) : <Card><Empty title="Yoklama kapalı"><p className="mb-4">Şu ana kadar {data.checkedIn} kişi yoklama verdi. Açtığında ekranda her birkaç saniyede değişen bir QR kod görünür.</p><div className="flex justify-center gap-2.5">{[10, 20, 45].map((m) => <Button key={m} variant={m === 10 ? 'primary' : 'secondary'} pending={form.pending} onClick={() => void open(m)}>{m} dakika aç</Button>)}</div></Empty></Card>}
    </>
  );
}

type Result = { ok: true; training: string; status: AttendanceStatus; at: string } | { ok: false; message: string };
declare global { interface Window { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } } }

/** Kod telefon kamerasıyla okutulunca bu sayfa açılır (?k=…). Destekleyen tarayıcılarda sayfanın içinden de taranabilir. */
export function CheckInPage({ initial }: { initial: string | null }) {
  const event = useEvent(), refresh = useRefresh();
  const [result, setResult] = useState<Result | null>(null), [scanning, setScanning] = useState(false), [busy, setBusy] = useState(Boolean(initial));
  const video = useRef<HTMLVideoElement>(null), sent = useRef(false);
  const send = useCallback(async (raw: string) => {
    const token = raw.includes('k=') ? decodeURIComponent(raw.split('k=')[1]!.split('&')[0]!) : raw;
    setBusy(true); setScanning(false);
    try { setResult({ ok: true, ...(await api<{ training: string; status: AttendanceStatus; at: string }>(`${event.api}/attendance/check-in`, { body: { token } })) }); void refresh(event.api); } catch (e) { setResult({ ok: false, message: e instanceof ApiError ? e.message : 'Yoklama alınamadı.' }); }
    setBusy(false);
  }, [event.api, refresh]);
  useEffect(() => { if (initial && !sent.current) { sent.current = true; window.history.replaceState(null, '', window.location.pathname); void send(initial); } }, [initial, send]);
  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | undefined, timer: ReturnType<typeof setInterval> | undefined, stopped = false;
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then((s) => {
      if (stopped) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; const v = video.current!; v.srcObject = s; void v.play();
      const detector = new window.BarcodeDetector!({ formats: ['qr_code'] });
      timer = setInterval(() => void detector.detect(v).then((codes) => { if (codes[0]) void send(codes[0].rawValue); }).catch(() => undefined), 350);
    }).catch(() => { setScanning(false); setResult({ ok: false, message: 'Kameraya erişilemedi. Telefonunun kamera uygulamasıyla okutabilirsin.' }); });
    return () => { stopped = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [scanning, send]);
  const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window;
  return (
    <div className="mx-auto max-w-md space-y-5 text-center">
      <h1 className="text-3xl font-bold">QR yoklama</h1>
      <div aria-live="assertive">
        {busy ? <Skeleton rows={2} /> : result?.ok ? <div className="rise space-y-2 rounded-[24px] border-2 border-link bg-surface p-8"><CircleCheck className="mx-auto size-16 text-link" aria-hidden /><p className="text-2xl font-bold">Yoklaman alındı</p><p className="text-muted">{result.training} · {time(result.at)}</p><AttendanceBadge status={result.status} /></div>
          : result ? <div className="space-y-2 rounded-[24px] border-2 border-danger-border bg-surface p-8"><CircleX className="mx-auto size-16 text-danger" aria-hidden /><p className="text-xl font-bold">{result.message}</p></div> : <p className="text-muted">Eğitmenin yansıttığı kodu telefon kameranla okut; bu sayfa kendiliğinden açılır.</p>}
      </div>
      {scanning && <video ref={video} muted playsInline className="aspect-square w-full rounded-[24px] border-2 border-link object-cover" />}
      {!result?.ok && !busy && <div className="space-y-4">{canScan && <Button size="lg" className="w-full" variant={scanning ? 'secondary' : 'primary'} onClick={() => { setResult(null); setScanning(!scanning); }}><Camera className="size-5" aria-hidden />{scanning ? 'Kamerayı kapat' : 'Kamerayla tara'}</Button>}<details className="rounded-xl border bg-surface p-4 text-left"><summary className="font-semibold">Kodu elle gir</summary><form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); void send(String(new FormData(e.currentTarget).get('kod')).trim()); }}><Input label="QR bağlantısı" name="kod" required /><Button type="submit" variant="secondary">Gönder</Button></form></details></div>}
      <ButtonLink variant="ghost" href={`${event.base}/devamim`}>Devam durumum</ButtonLink>
    </div>
  );
}

interface Rate { userId: string; fullName: string; attended: number; late: number; excused: number; absent: number; total: number; percent: number | null; state?: 'NONE' | 'FAILING' | 'WARNING' | 'OK' }
export function MyAttendance() {
  const event = useEvent();
  return (
    <>
      <PageHead title="Devam durumum" actions={!event.archived && <ButtonLink href={`${event.base}/yoklama`}><Camera className="size-4" aria-hidden />Yoklama ver</ButtonLink>} />
      <Load<{ requiredPercent: number; warnBelowPercent: number; excusedCountsAsPresent: boolean; rate: Rate | null; sessions: { id: string; title: string; startsAt: string; location: string; status: AttendanceStatus | null }[] }> path={`${event.api}/attendance/mine`}>{(d) => { const p = d.rate?.percent ?? null, risky = p !== null && p < d.warnBelowPercent; return <>
        <Card><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm text-muted">Devam oranı</p><p className="text-5xl font-bold tabular">{p === null ? '–' : `%${number(p)}`}</p></div>{p !== null && <Badge tone={p < d.requiredPercent ? 'bad' : risky ? 'care' : 'good'}>{p < d.requiredPercent ? 'Eşiğin altındasın' : risky ? 'Sınıra yakınsın' : 'Yeterli'}</Badge>}</div>
          <div className="relative my-4 pb-6"><Bar percent={p ?? 0} label="Devam oranı" /><span aria-hidden className="absolute -top-1 h-4 w-0.5 bg-warn" style={{ left: `${d.requiredPercent}%` }} /><span className="absolute top-4 -translate-x-1/2 text-xs whitespace-nowrap text-muted" style={{ left: `${Math.min(88, d.requiredPercent)}%` }}>En az %{d.requiredPercent}</span></div>
          {d.rate && d.rate.total > 0 && <p className="text-sm text-muted">{d.rate.total} tamamlanan oturum: {d.rate.attended} katıldın ({d.rate.late} geç), {d.rate.excused} mazeretli, {d.rate.absent} mazeretsiz. Mazeretli oturum {d.excusedCountsAsPresent ? 'katılım sayılır' : 'katılım sayılmaz'}.</p>}</Card>
        <Card title="Oturumlar" flush><ul className="divide-y border-t">{d.sessions.map((s) => <li key={s.id}><Link href={`${event.base}/egitimler/${s.id}`} className="flex min-h-16 items-center justify-between gap-4 px-5 py-2.5 no-underline hover:bg-surface-2"><span><span className="block font-semibold">{s.title}</span><span className="text-[13px] text-muted">{dateTime(s.startsAt)} · {s.location}</span></span>{s.status ? <AttendanceBadge status={s.status} /> : <Badge>Gelecek</Badge>}</Link></li>)}</ul></Card></>; }}</Load>
    </>
  );
}

export function AttendanceReport() {
  const event = useEvent();
  const [only, setOnly] = useState('');
  const state = { NONE: ['Oturum yok', 'calm'], FAILING: ['Eşiğin altında', 'bad'], WARNING: ['Riskli', 'care'], OK: ['Yeterli', 'good'] } as const;
  return (
    <>
      <PageHead title="Devam raporu" text="Tamamlanan ve iptal edilmeyen oturumlar üzerinden hesaplanır." actions={<><ButtonAnchor href={`/api/v1${event.api}/reports/export/devam?format=xlsx`}>Excel</ButtonAnchor><ButtonAnchor href={`/api/v1${event.api}/reports/export/devam?format=csv`}>CSV</ButtonAnchor></>} />
      <Load<{ requiredPercent: number; warnBelowPercent: number; people: Required<Rate>[] }> path={`${event.api}/attendance/report`} rows={8}>{(d) => <><p className="text-sm text-muted">Belge eşiği %{d.requiredPercent}, uyarı sınırı %{d.warnBelowPercent}. Etkinlik ayarlarından değişir.</p><Select className="max-w-xs" label="Durum" placeholder={`Hepsi (${d.people.length})`} value={only} onChange={(e) => setOnly(e.target.value)} options={(['FAILING', 'WARNING', 'OK'] as const).map((s) => ({ value: s, label: `${state[s][0]} (${d.people.filter((p) => p.state === s).length})` }))} />
        <Card flush>{d.people.length ? <Table label="Devam raporu" head={['Katılımcı', 'Oturum', LABELS.attendance.PRESENT, LABELS.attendance.LATE, LABELS.attendance.EXCUSED, LABELS.attendance.ABSENT, 'Oran', 'Durum']}>{d.people.filter((p) => !only || p.state === only).map((p) => <tr key={p.userId} className="tabular"><td className="font-semibold">{p.fullName}</td><td>{p.total}</td><td>{p.attended}</td><td>{p.late}</td><td>{p.excused}</td><td>{p.absent}</td><td className="font-bold">{p.percent === null ? '–' : `%${number(p.percent)}`}</td><td><Badge tone={state[p.state][1]}>{state[p.state][0]}</Badge></td></tr>)}</Table> : <Empty title="Katılımcı yok" />}</Card></>}</Load>
    </>
  );
}
