import type { Metadata } from 'next';
import { MyAttendance } from '@/features/trainings/attendance';

export const metadata: Metadata = { title: 'Devam durumum' };
export default function Page() { return <MyAttendance />; }
