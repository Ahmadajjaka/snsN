import type { AppointmentStatus, CurrencyCode, LabOrderStatus, Lang, NavModule, ToothCondition } from '../types';

export const NAV_LABELS: Record<NavModule, { ar: string; en: string }> = {
  dashboard: { ar: 'لوحة التحكم', en: 'Dashboard' },
  patients: { ar: 'المرضى', en: 'Patients' },
  appointments: { ar: 'المواعيد', en: 'Appointments' },
  odontogram: { ar: 'المخطط السني', en: 'Dental Chart' },
  treatments: { ar: 'العلاجات', en: 'Treatments' },
  plans: { ar: 'الخطط العلاجية', en: 'Treatment Plans' },
  lab_orders: { ar: 'مختبر الأسنان', en: 'Lab Orders' },
  prescriptions: { ar: 'الوصفات الطبية', en: 'Prescriptions' },
  finance: { ar: 'المالية', en: 'Finance' },
  inventory: { ar: 'المخزون', en: 'Inventory' },
  reports: { ar: 'التقارير', en: 'Reports' },
  settings: { ar: 'الإعدادات', en: 'Settings' },
};

export const LAB_STATUS_META: Record<
  LabOrderStatus,
  { ar: string; en: string; color: string; bg: string }
> = {
  ordered: { ar: 'مطلوب', en: 'Ordered', color: 'text-[#5B6877]', bg: 'bg-[#EFF2F5]' },
  sent: { ar: 'أُرسل للمخبر', en: 'Sent to Lab', color: 'text-[#174A78]', bg: 'bg-[#EAF1F8]' },
  in_lab: { ar: 'قيد التنفيذ', en: 'In Lab', color: 'text-[#1B6CA8]', bg: 'bg-[#E5F2FB]' },
  received: { ar: 'استُلم بالعيادة', en: 'Received', color: 'text-[#8E6F36]', bg: 'bg-[#FBF5E8]' },
  try_in: { ar: 'تجربة للمريض', en: 'Try-In', color: 'text-[#B57A1A]', bg: 'bg-[#FDF4E3]' },
  fitted: { ar: 'تم التركيب', en: 'Fitted', color: 'text-[#217A58]', bg: 'bg-[#E6F6F0]' },
  remake: { ar: 'إعادة تصنيع', en: 'Remake', color: 'text-[#B63E3A]', bg: 'bg-[#FCECEB]' },
  cancelled: { ar: 'ملغي', en: 'Cancelled', color: 'text-[#5B6877]', bg: 'bg-[#EFF2F5]' },
};

export const APPT_STATUS_META: Record<
  AppointmentStatus,
  { ar: string; en: string; color: string; bg: string; dot: string }
> = {
  Scheduled: { ar: 'مجدول', en: 'Scheduled', color: 'text-[#174A78]', bg: 'bg-[#EAF1F8]', dot: '#174A78' },
  Confirmed: { ar: 'مؤكد', en: 'Confirmed', color: 'text-[#1B6CA8]', bg: 'bg-[#E5F2FB]', dot: '#2A7EC2' },
  Arrived: { ar: 'حاضر', en: 'Arrived', color: 'text-[#B57A1A]', bg: 'bg-[#FDF4E3]', dot: '#E6A23C' },
  'In Treatment': { ar: 'في العلاج', en: 'In Treatment', color: 'text-[#217A58]', bg: 'bg-[#E6F6F0]', dot: '#2E9D72' },
  Completed: { ar: 'مكتمل', en: 'Completed', color: 'text-[#2E9D72]', bg: 'bg-[#EBF7F2]', dot: '#2E9D72' },
  Cancelled: { ar: 'ملغي', en: 'Cancelled', color: 'text-[#B63E3A]', bg: 'bg-[#FCECEB]', dot: '#D9534F' },
  'No Show': { ar: 'لم يحضر', en: 'No Show', color: 'text-[#5B6877]', bg: 'bg-[#EFF2F5]', dot: '#8D99A6' },
};

export const TOOTH_CONDITION_META: Record<
  ToothCondition,
  { ar: string; en: string; fill: string; stroke: string; badgeBg: string }
> = {
  healthy: { ar: 'سليم', en: 'Healthy', fill: '#FFFFFF', stroke: '#8CA0B5', badgeBg: '#F3F5F7' },
  caries: { ar: 'تسوس', en: 'Caries', fill: '#D9534F', stroke: '#9E312E', badgeBg: '#FCECEB' },
  filling: { ar: 'حشوة', en: 'Filling', fill: '#3A7EC2', stroke: '#1F558A', badgeBg: '#EAF2FA' },
  crown: { ar: 'تاج', en: 'Crown', fill: '#C7A76C', stroke: '#9A7B40', badgeBg: '#FBF5E8' },
  bridge: { ar: 'جسر', en: 'Bridge', fill: '#A8824B', stroke: '#7A5D33', badgeBg: '#F6F0E4' },
  implant: { ar: 'زراعة', en: 'Implant', fill: '#2E9D72', stroke: '#1D6E4F', badgeBg: '#E7F6F0' },
  root_canal: { ar: 'علاج عصب', en: 'Root Canal', fill: '#E6A23C', stroke: '#B0761D', badgeBg: '#FDF4E3' },
  extraction: { ar: 'خلع', en: 'Extraction', fill: '#8B5CF6', stroke: '#5B34B5', badgeBg: '#F2ECFE' },
  missing: { ar: 'مفقود', en: 'Missing', fill: '#CBD4DF', stroke: '#7C8A99', badgeBg: '#EEF1F5' },
  periodontal: { ar: 'حالة لثوية', en: 'Periodontal', fill: '#E07A86', stroke: '#A5434E', badgeBg: '#FCECEF' },
};

export function tr(lang: Lang, ar: string, en: string): string {
  return lang === 'ar' ? ar : en;
}

export function formatMoney(amount: number, currency: CurrencyCode = 'USD'): string {
  const num = Number.isFinite(amount) ? amount : 0;
  if (currency === 'SYP') {
    return `${Math.round(num).toLocaleString('en-US')} SYP`;
  }
  const sym = currency === 'EUR' ? '€' : '$';
  return `${sym}${num.toLocaleString('en-US', { minimumFractionDigits: num % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function formatShortDate(iso: string, lang: Lang): string {
  if (!iso) return '—';
  const datePart = iso.slice(0, 10);
  const d = new Date(`${datePart}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function calculateAge(birthDate: string): number | null {
  if (!birthDate) return null;
  const b = new Date(birthDate);
  if (Number.isNaN(b.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - b.getFullYear();
  const m = today.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age -= 1;
  return age >= 0 ? age : null;
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const escape = (v: string | number | null | undefined) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  // Add UTF-8 BOM so Microsoft Excel renders Arabic cleanly
  const csv = '\uFEFF' + [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
