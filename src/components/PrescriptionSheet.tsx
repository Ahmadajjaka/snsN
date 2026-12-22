import { formatShortDate, tr } from '../lib/i18n';
import type { Lang, PrescriptionLabTest, PrescriptionMedication } from '../types';
import { ToothMark } from './ToothLogo';

export interface PrescriptionSheetProps {
  lang: Lang;
  rxNumber: string;
  issueDate: string;
  doctorName?: string;
  doctorSpecialty?: string;
  diagnosis?: string;
  instructions?: string;
  patientName: string;
  patientCode?: string;
  patientPhone?: string;
  patientAge?: number | null;
  patientGender?: 'female' | 'male' | '';
  medications: PrescriptionMedication[];
  labTests: PrescriptionLabTest[];
  clinicSettings: Record<string, string>;
  compact?: boolean;
}

export function PrescriptionSheet({
  lang,
  rxNumber,
  issueDate,
  doctorName,
  doctorSpecialty,
  diagnosis,
  instructions,
  patientName,
  patientCode,
  patientPhone,
  patientAge,
  patientGender,
  medications,
  labTests,
  clinicSettings,
  compact = false,
}: PrescriptionSheetProps) {
  const clinicName =
    lang === 'ar'
      ? clinicSettings.clinic_name_ar || 'عيادة د. ميسم لطب وتجميل الأسنان'
      : clinicSettings.clinic_name_en || 'DR MAYSAM Dental Clinic';
  const address = lang === 'ar' ? clinicSettings.address_ar || '' : clinicSettings.address_en || '';
  const phone = clinicSettings.phone || '';
  const email = clinicSettings.email || '';
  const doctorLabel = doctorName?.trim() || 'Dr. Maysam Alhaj Hamdo';
  const specialtyLabel = doctorSpecialty?.trim() || 'Dental Surgery & Aesthetic Dentistry';

  const hasMeds = medications.length > 0;
  const hasLabs = labTests.length > 0;
  const docHeading =
    hasMeds && hasLabs
      ? tr(lang, 'وصفة طبية وطلب تحاليل مخبرية', 'Medical Prescription & Lab Request')
      : hasLabs
      ? tr(lang, 'طلب تحاليل وفحوصات مخبرية', 'Laboratory Investigations Request')
      : tr(lang, 'وصفة طبية', 'Medical Prescription');

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`relative bg-white text-[#29323D] flex flex-col justify-between overflow-hidden ${
        compact ? 'min-h-[560px]' : 'min-h-[720px]'
      }`}
    >
      {/* Subtle Brand Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.035]"
      >
        <ToothMark size={compact ? 220 : 280} variant="gold" />
      </div>

      <div className="relative z-10 space-y-5">
        {/* Official Navy & Champagne Gold Medical Letterhead */}
        <div className="rounded-t-md overflow-hidden border border-[#0F2A5C]">
          <div className="bg-[#0F2A5C] text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <ToothMark size={compact ? 40 : 48} variant="gold" />
              <div>
                <div
                  className={`${compact ? 'text-2xl' : 'text-3xl'} font-bold tracking-wide text-white leading-none`}
                  style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
                  dir="ltr"
                >
                  DR MAYSAM
                </div>
                <div
                  className="text-xs text-[#E5CFA0] mt-1 tracking-wide"
                  style={{ fontFamily: '"Pinyon Script", cursive' }}
                  dir="ltr"
                >
                  {clinicSettings.tagline || 'Where Beauty Meets Dentistry'}
                </div>
              </div>
            </div>
            <div className={lang === 'ar' ? 'text-left' : 'text-right'} dir="ltr">
              <div
                className={`${compact ? 'text-base' : 'text-lg'} font-bold text-[#F3DFB5] leading-tight`}
                style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
              >
                {doctorLabel}
              </div>
              <div className="text-[11px] text-white/80 mt-0.5">{specialtyLabel}</div>
              <div className="text-[10px] text-white/60 mt-1">{clinicName}</div>
            </div>
          </div>
          <div className="h-1 bg-gradient-to-r from-[#C7A76C] via-[#F1D891] to-[#C7A76C]" />
        </div>

        {/* Document Heading & Reference Strip */}
        <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[#E1E6EC]">
          <div>
            <div className={`${compact ? 'text-base' : 'text-lg'} font-bold text-[#0F2A5C]`}>{docHeading}</div>
            <div className="text-xs text-[#5B6877] mt-0.5 tabular-nums">
              {tr(lang, 'تاريخ الإصدار:', 'Issue Date:')}{' '}
              <strong className="text-[#29323D]">{formatShortDate(issueDate, lang)}</strong>
            </div>
          </div>
          <div className={`text-xs ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
            <div className="text-[#5B6877]">{tr(lang, 'الرقم المرجعي', 'Reference No.')}</div>
            <div className="font-mono font-bold text-[#174A78] tabular-nums" dir="ltr">
              {rxNumber || 'DRAFT'}
            </div>
          </div>
        </div>

        {/* Patient Metadata Box */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8FAFC] border border-[#E1E6EC] rounded-md p-3.5 text-xs">
          <div className="col-span-2">
            <div className="text-[10px] text-[#5B6877]">{tr(lang, 'اسم المريض', 'Patient Name')}</div>
            <div className="font-bold text-[#0F2A5C] text-sm mt-0.5">
              {patientName.trim() || tr(lang, '— غير محدد —', '— Not specified —')}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#5B6877]">{tr(lang, 'رقم الملف', 'File Code')}</div>
            <div className="font-mono font-semibold text-[#29323D] mt-0.5 tabular-nums" dir="ltr">
              {patientCode || '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#5B6877]">{tr(lang, 'العمر / الجنس', 'Age / Gender')}</div>
            <div className="text-[#29323D] mt-0.5 tabular-nums">
              {patientAge !== null && patientAge !== undefined ? `${patientAge} ${tr(lang, 'سنة', 'yrs')}` : '—'}
              {patientGender ? ` · ${patientGender === 'female' ? tr(lang, 'أنثى', 'Female') : tr(lang, 'ذكر', 'Male')}` : ''}
            </div>
          </div>
          {diagnosis?.trim() && (
            <div className="col-span-2 sm:col-span-4 pt-2 border-t border-[#E1E6EC]">
              <span className="text-[10px] text-[#5B6877]">{tr(lang, 'التشخيص السريري:', 'Clinical Diagnosis:')}</span>{' '}
              <span className="font-semibold text-[#29323D]">{diagnosis}</span>
            </div>
          )}
        </div>

        {/* Empty placeholder when live preview has no items yet */}
        {!hasMeds && !hasLabs && (
          <div className="py-12 border border-dashed border-[#D1DAE5] rounded-md text-center text-xs text-[#8A97A8]">
            {tr(
              lang,
              'اختر دواءً أو تحليلاً مخبرياً من القائمة لبناء الوصفة الطبية مباشرة.',
              'Select a medication or laboratory test from the builder to preview the prescription live.',
            )}
          </div>
        )}

        {/* Medications Section (Rx) */}
        {hasMeds && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between border-b border-[#C7A76C]/60 pb-1.5">
              <div className="flex items-center gap-2">
                <span
                  className="text-3xl font-bold text-[#174A78] leading-none"
                  style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
                  dir="ltr"
                >
                  ℞
                </span>
                <span className="text-sm font-bold text-[#0F2A5C]">
                  {tr(lang, 'الأدوية الموصوفة', 'Prescribed Medications')}
                </span>
              </div>
              <span className="text-[11px] text-[#5B6877] tabular-nums">
                {medications.length} {tr(lang, 'صنف', 'item(s)')}
              </span>
            </div>
            <div className="divide-y divide-dashed divide-[#D6DEE8]">
              {medications.map((med, i) => (
                <div key={i} className="py-2.5 flex items-start justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-bold text-[#0F2A5C]" dir="ltr">
                      {i + 1}. {med.name}
                    </div>
                    <div className="text-xs text-[#29323D]">
                      {med.dose}
                      {med.duration ? ` · ${med.duration}` : ''}
                    </div>
                    {med.notes && <div className="text-[11px] text-[#5B6877]">{med.notes}</div>}
                  </div>
                  <span className="font-mono text-[11px] text-[#C7A76C] font-semibold shrink-0 tabular-nums" dir="ltr">
                    #{String(i + 1).padStart(2, '0')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Laboratory Investigations Checklist Table */}
        {hasLabs && (
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between border-b border-[#C7A76C]/60 pb-1.5">
              <div className="text-sm font-bold text-[#0F2A5C]">
                {tr(lang, 'التحاليل والفحوصات المخبرية المطلوبة', 'Requested Laboratory Investigations')}
              </div>
              <span className="text-[11px] text-[#5B6877] tabular-nums">
                {labTests.length} {tr(lang, 'تحليل', 'test(s)')}
              </span>
            </div>
            <table className="w-full text-xs border-collapse border border-[#E1E6EC]">
              <thead>
                <tr className="bg-[#F3F5F7] text-[#29323D]">
                  <th className="py-2 px-2.5 border border-[#E1E6EC] w-8 text-center">✓</th>
                  <th className={`py-2 px-2.5 border border-[#E1E6EC] ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                    {tr(lang, 'اسم التحليل / الفحص', 'Investigation / Test')}
                  </th>
                  <th className={`py-2 px-2.5 border border-[#E1E6EC] ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                    {tr(lang, 'التصنيف', 'Category')}
                  </th>
                  <th className={`py-2 px-2.5 border border-[#E1E6EC] ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                    {tr(lang, 'ملاحظات', 'Notes')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {labTests.map((lab, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-2.5 border border-[#E1E6EC] text-center">
                      <span className="inline-block w-3.5 h-3.5 border border-[#174A78] rounded-[2px] align-middle" />
                    </td>
                    <td className="py-2 px-2.5 border border-[#E1E6EC] font-semibold text-[#0F2A5C]" dir="ltr">
                      {lab.name}
                    </td>
                    <td className="py-2 px-2.5 border border-[#E1E6EC] text-[#5B6877]">{lab.category || '—'}</td>
                    <td className="py-2 px-2.5 border border-[#E1E6EC] text-[#5B6877]">{lab.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Care Instructions */}
        {instructions?.trim() && (
          <div className="p-3.5 bg-[#FAF7F0] border border-[#E8D7B2] rounded-md text-xs text-[#29323D] leading-relaxed">
            <strong className="text-[#8E6F36]">{tr(lang, 'تعليمات وإرشادات للمريض:', 'Patient Care Instructions:')}</strong>{' '}
            {instructions}
          </div>
        )}
      </div>

      {/* Official Signature, Stamp & Clinic Contact Footer */}
      <div className="relative z-10 pt-8 mt-6 space-y-5">
        <div className="flex flex-wrap justify-between items-end gap-6">
          <div className="text-xs text-[#5B6877] space-y-1">
            <div className="font-medium text-[#0F2A5C]">
              {tr(lang, 'مع أطيب التمنيات بدوام الصحة والابتسامة الجميلة', 'Wishing you lasting health and a radiant smile')}
            </div>
            {patientPhone && (
              <div className="text-[11px]" dir="ltr">
                Patient Tel: <span className="font-mono">{patientPhone}</span>
              </div>
            )}
          </div>
          <div className="text-center min-w-[220px]">
            <div
              className="text-base font-bold text-[#0F2A5C]"
              style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
              dir="ltr"
            >
              {doctorLabel}
            </div>
            <div className="text-[10px] text-[#B4863A] mt-0.5" dir="ltr">
              DR MAYSAM Dental Clinic
            </div>
            <div className="mt-2 min-h-[58px] flex items-center justify-center gap-3">
              {clinicSettings.doctor_signature_url && (
                <img
                  src={clinicSettings.doctor_signature_url}
                  alt="Doctor Signature"
                  className="max-h-14 max-w-[130px] object-contain"
                />
              )}
              {clinicSettings.clinic_stamp_url && (
                <img
                  src={clinicSettings.clinic_stamp_url}
                  alt="Clinic Stamp"
                  className="max-h-14 max-w-[72px] object-contain opacity-90"
                />
              )}
            </div>
            <div className="border-t border-[#174A78]/50 pt-1 text-[11px] text-[#5B6877]">
              {tr(lang, 'التوقيع والختم الطبي', 'Doctor Signature & Stamp')}
            </div>
          </div>
        </div>
        <div className="pt-3 border-t-2 border-[#C7A76C]/70 flex flex-wrap justify-between items-center gap-2 text-[10px] text-[#5B6877]">
          <span>
            {clinicName}
            {address ? ` · ${address}` : ''}
          </span>
          <span className="font-mono" dir="ltr">
            {[phone, email].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>
    </div>
  );
}
