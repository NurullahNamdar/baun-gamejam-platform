import type { Metadata } from 'next';
import { AttendanceReport } from '@/features/trainings/attendance';

export const metadata: Metadata = { title: 'Devam raporu' };
export default function Page() { return <AttendanceReport />; }
