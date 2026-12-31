import { LABELS, type ApplicationStatus, type AttendanceStatus } from '@gj/shared';
import { Badge, type Tone } from '@/ui';

const APP: Record<ApplicationStatus, Tone> = { SUBMITTED: 'calm', WITHDRAWN: 'calm', SELECTED: 'good', WAITLISTED: 'care', REJECTED: 'bad', CONFIRMED: 'good', DECLINED: 'calm' };
export const ApplicationBadge = ({ status }: { status: ApplicationStatus }) => <Badge tone={APP[status]}>{LABELS.application[status]}</Badge>;
const ATT: Record<AttendanceStatus, Tone> = { PRESENT: 'good', LATE: 'care', EXCUSED: 'corp', ABSENT: 'bad' };
export const AttendanceBadge = ({ status }: { status: AttendanceStatus | null }) => (status ? <Badge tone={ATT[status]}>{LABELS.attendance[status]}</Badge> : <Badge>Kayıt yok</Badge>);
export const PayoutBadge = ({ status }: { status: keyof typeof LABELS.payout }) => <Badge tone={status === 'PAID' ? 'corp' : status === 'APPROVED' ? 'good' : 'care'}>{LABELS.payout[status]}</Badge>;
export const GameBadge = ({ status }: { status: keyof typeof LABELS.game }) => <Badge tone={status === 'PUBLISHED' ? 'good' : status === 'PENDING_APPROVAL' ? 'care' : 'calm'}>{LABELS.game[status]}</Badge>;
export const TicketBadge = ({ status }: { status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' }) => <Badge tone={{ OPEN: 'care' as const, IN_PROGRESS: 'good' as const, RESOLVED: 'calm' as const }[status]}>{{ OPEN: 'Yanıt bekliyor', IN_PROGRESS: 'İlgileniliyor', RESOLVED: 'Çözüldü' }[status]}</Badge>;
