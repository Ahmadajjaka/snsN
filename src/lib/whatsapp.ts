import type { Lang, PrescriptionLabTest, PrescriptionMedication } from '../types';

/**
 * Normalize phone digits for wa.me deep links without hardcoding country when already prefixed.
 */
export function normalizeWhatsAppPhone(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits.slice(1);
  if (digits.startsWith('00')) return digits.slice(2);
  // Common Syrian mobile local format (09XXXXXXXX -> 9639XXXXXXXX)
  if (/^09\d{8}$/.test(digits)) {
    return `963${digits.slice(1)}`;
  }
  return digits.replace(/^0+/, '');
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized || normalized.length < 7) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function buildAppointmentReminderText(params: {
  lang: Lang;
  clinicName: string;
  patientName: string;
  date: string;
  time: string;
  procedure: string;
}): string {
  if (params.lang === 'ar') {
    return [
      `مرحباً ${params.patientName}،`,
      `نود تذكيرك بموعدك في ${params.clinicName}:`,
      `التاريخ: ${params.date}`,
      `الوقت: ${params.time}`,
      `الإجراء: ${params.procedure}`,
      `يرجى التواصل معنا في حال الرغبة بتعديل الموعد. نتمنى لك يوماً سعيداً.`,
    ].join('\n');
  }
  return [
    `Hello ${params.patientName},`,
    `This is a reminder for your appointment at ${params.clinicName}:`,
    `Date: ${params.date}`,
    `Time: ${params.time}`,
    `Procedure: ${params.procedure}`,
    `Please reply if you need to reschedule. We look forward to seeing you.`,
  ].join('\n');
}

export function buildBalanceReminderText(params: {
  lang: Lang;
  clinicName: string;
  patientName: string;
  invoiceNumber: string;
  remainingText: string;
}): string {
  if (params.lang === 'ar') {
    return [
      `مرحباً ${params.patientName}،`,
      `تحية طيبة من ${params.clinicName}.`,
      `نود التذكير بالرصيد المتبقي للفاتورة رقم ${params.invoiceNumber}: ${params.remainingText}.`,
      `نشكر تعاونكم ونتمنى لكم دوام الصحة والعافية.`,
    ].join('\n');
  }
  return [
    `Hello ${params.patientName},`,
    `Warm greetings from ${params.clinicName}.`,
    `A gentle reminder regarding the remaining balance on invoice ${params.invoiceNumber}: ${params.remainingText}.`,
    `Thank you and wishing you lasting health.`,
  ].join('\n');
}

export function buildPrescriptionWhatsAppText(params: {
  lang: Lang;
  doctorName: string;
  patientName: string;
  rxNumber: string;
  medications: PrescriptionMedication[];
  labTests: PrescriptionLabTest[];
  instructions?: string;
}): string {
  const lines: string[] = [];
  if (params.lang === 'ar') {
    lines.push(`وصفة طبية — ${params.doctorName}`);
    lines.push(`المريض: ${params.patientName} (${params.rxNumber})`);
    if (params.medications.length > 0) {
      lines.push('', 'الأدوية:');
      params.medications.forEach((m, i) => {
        lines.push(`${i + 1}. ${m.name} — ${m.dose} (${m.duration})${m.notes ? ` · ${m.notes}` : ''}`);
      });
    }
    if (params.labTests.length > 0) {
      lines.push('', 'التحاليل المطلوبة:');
      params.labTests.forEach((l, i) => {
        lines.push(`${i + 1}. ${l.name}${l.notes ? ` (${l.notes})` : ''}`);
      });
    }
    if (params.instructions?.trim()) {
      lines.push('', `التعليمات: ${params.instructions.trim()}`);
    }
    lines.push('', 'مع أطيب التمنيات بالشفاء العاجل — DR MAYSAM Dental Clinic');
  } else {
    lines.push(`Prescription — ${params.doctorName}`);
    lines.push(`Patient: ${params.patientName} (${params.rxNumber})`);
    if (params.medications.length > 0) {
      lines.push('', 'Medications:');
      params.medications.forEach((m, i) => {
        lines.push(`${i + 1}. ${m.name} — ${m.dose} (${m.duration})${m.notes ? ` · ${m.notes}` : ''}`);
      });
    }
    if (params.labTests.length > 0) {
      lines.push('', 'Requested Lab Tests:');
      params.labTests.forEach((l, i) => {
        lines.push(`${i + 1}. ${l.name}${l.notes ? ` (${l.notes})` : ''}`);
      });
    }
    if (params.instructions?.trim()) {
      lines.push('', `Instructions: ${params.instructions.trim()}`);
    }
    lines.push('', 'Wishing you a speedy recovery — DR MAYSAM Dental Clinic');
  }
  return lines.join('\n');
}

export function buildLabReadyText(params: {
  lang: Lang;
  clinicName: string;
  patientName: string;
  workType: string;
  toothFdi?: string;
}): string {
  if (params.lang === 'ar') {
    return [
      `مرحباً ${params.patientName}،`,
      `يسرنا إبلاغك بأن طلبك المخبري (${params.workType}${params.toothFdi ? ` - سن ${params.toothFdi}` : ''}) قد وصل إلى ${params.clinicName} وجاهز للتركيب.`,
      `يرجى التواصل معنا لتحديد موعدك القادم.`,
    ].join('\n');
  }
  return [
    `Hello ${params.patientName},`,
    `Great news! Your dental lab work (${params.workType}${params.toothFdi ? ` - tooth ${params.toothFdi}` : ''}) has arrived at ${params.clinicName} and is ready for fitting.`,
    `Please reply to book your appointment.`,
  ].join('\n');
}

export function buildRecallCheckupText(params: {
  lang: Lang;
  clinicName: string;
  patientName: string;
  daysSinceLastVisit: number;
}): string {
  if (params.lang === 'ar') {
    return [
      `مرحباً ${params.patientName}،`,
      `نفتقد زيارتك في ${params.clinicName}! مرّ أكثر من ${params.daysSinceLastVisit} يوماً على آخر زيارة لك.`,
      `نوصي بحجز موعد للفحص الدوري وتنظيف الأسنان للحفاظ على صحة ابتسامتك.`,
    ].join('\n');
  }
  return [
    `Hello ${params.patientName},`,
    `It has been ${params.daysSinceLastVisit} days since your last visit to ${params.clinicName}.`,
    `We recommend booking a routine checkup and cleaning to keep your smile healthy.`,
  ].join('\n');
}
