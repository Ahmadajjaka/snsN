import { formatShortDate, tr } from '../lib/i18n';
import type { Lang } from '../types';
import { ToothMark } from './ToothLogo';

export interface ConsentSheetProps {
  lang: Lang;
  title: string;
  procedureLabel: string;
  clauses: string[];
  toothRef?: string;
  extraNotes?: string;
  issueDate: string;
  doctorName?: string;
  patientName: string;
  patientCode?: string;
  patientPhone?: string;
  patientAge?: number | null;
  patientGender?: 'female' | 'male' | '';
  patientSignatureData?: string;
  consentNumber?: string;
  clinicSettings: Record<string, string>;
  compact?: boolean;
}

export function ConsentSheet({
  lang,
  title,
  procedureLabel,
  clauses,
  toothRef,
  extraNotes,
  issueDate,
  doctorName,
  patientName,
  patientCode,
  patientPhone,
  patientAge,
  patientGender,
  patientSignatureData,
  consentNumber,
  clinicSettings,
  compact = false,
}: ConsentSheetProps) {
  const clinicName =
    lang === 'ar'
      ? clinicSettings.clinic_name_ar || 'عيادة د. ميسم لطب وتجميل الأسنان'
      : clinicSettings.clinic_name_en || 'DR MAYSAM Dental Clinic';
  const address = lang === 'ar' ? clinicSettings.address_ar || '' : clinicSettings.address_en || '';
  const phone = clinicSettings.phone || '';
  const doctorLabel = doctorName?.trim() || 'Dr. Maysam Alhaj Hamdo';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`relative bg-white text-[#29323D] flex flex-col justify-between overflow-hidden ${
        compact ? 'min-h-[560px]' : 'min-h-[720px]'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.03]"
      >
        <ToothMark size={compact ? 210 : 270} variant="gold" />
      </div>

      <div className="relative z-10 space-y-5">
        {/* Letterhead */}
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
                  className="text-xs text-[#E5CFA0] mt-1"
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
              <div className="text-[11px] text-white/80 mt-0.5">Dental Surgery & Aesthetic Dentistry</div>
              <div className="text-[10px] text-white/60 mt-1">{clinicName}</div>
            </div>
          </div>
          <div className="h-1 bg-gradient-to-r from-[#C7A76C] via-[#F1D891] to-[#C7A76C]" />
        </div>

        {/* Title */}
        <div className="text-center pb-3 border-b border-[#E1E6EC]">
          <div className="text-lg font-bold text-[#0F2A5C]">{title}</div>
          <div className="text-xs text-[#5B6877] mt-1">
            {consentNumber ? <span className="font-mono text-[#174A78] me-2">{consentNumber} ·</span> : null}
            {tr(lang, 'الإجراء:', 'Procedure:')} <strong className="text-[#174A78]">{procedureLabel}</strong>
            {toothRef ? ` · FDI ${toothRef}` : ''}
            {' · '}
            {formatShortDate(issueDate, lang)}
          </div>
        </div>

        {/* Patient Metadata */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8FAFC] border border-[#E1E6EC] rounded-md p-3.5 text-xs">
          <div className="col-span-2">
            <div className="text-[10px] text-[#5B6877]">{tr(lang, 'اسم المريض / ولي الأمر', 'Patient / Guardian Name')}</div>
            <div className="font-bold text-[#0F2A5C] text-sm mt-0.5">
              {patientName.trim() || '__________________________'}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#5B6877]">{tr(lang, 'رقم الملف', 'File Code')}</div>
            <div className="font-mono font-semibold text-[#29323D] mt-0.5">{patientCode || '—'}</div>
          </div>
          <div>
            <div className="text-[10px] text-[#5B6877]">{tr(lang, 'العمر / الجنس', 'Age / Gender')}</div>
            <div className="text-[#29323D] mt-0.5">
              {patientAge !== null && patientAge !== undefined ? `${patientAge} ${tr(lang, 'سنة', 'yrs')}` : '—'}
              {patientGender ? ` · ${patientGender === 'female' ? tr(lang, 'أنثى', 'Female') : tr(lang, 'ذكر', 'Male')}` : ''}
            </div>
          </div>
        </div>

        {/* Clauses */}
        <ol className="space-y-2.5 text-xs leading-relaxed text-[#29323D] list-decimal list-inside">
          {clauses.filter((c) => c.trim()).map((clause, idx) => (
            <li key={idx} className="p-2.5 rounded border border-[#E8ECF2] bg-white">
              {clause}
            </li>
          ))}
        </ol>

        {extraNotes?.trim() && (
          <div className="p-3 bg-[#FAF7F0] border border-[#E8D7B2] rounded-md text-xs text-[#29323D]">
            <strong className="text-[#8E6F36]">{tr(lang, 'ملاحظات إضافية:', 'Additional Notes:')}</strong> {extraNotes}
          </div>
        )}
      </div>

      {/* Dual Signature Footer */}
      <div className="relative z-10 pt-8 mt-6 space-y-5">
        <div className="grid grid-cols-2 gap-6 items-end text-center text-xs">
          <div>
            <div className="min-h-[58px] flex flex-col items-center justify-end pb-1 text-[11px] text-[#8A97A8]">
              {patientSignatureData && (
                <img
                  src={patientSignatureData}
                  alt="Patient Signature"
                  className="max-h-14 max-w-[180px] object-contain"
                />
              )}
              {patientPhone && !patientSignatureData && <span className="font-mono" dir="ltr">{patientPhone}</span>}
            </div>
            <div className="border-t border-[#174A78]/50 pt-1.5 font-semibold text-[#0F2A5C]">
              {tr(lang, 'توقيع المريض / ولي الأمر والتاريخ', 'Patient / Guardian Signature & Date')}
            </div>
          </div>
          <div>
            <div
              className="text-sm font-bold text-[#0F2A5C]"
              style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
              dir="ltr"
            >
              {doctorLabel}
            </div>
            <div className="min-h-[58px] flex items-center justify-center gap-3">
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
            <div className="border-t border-[#174A78]/50 pt-1.5 font-semibold text-[#0F2A5C]">
              {tr(lang, 'توقيع وختم الطبيبة المعالجة', 'Doctor Signature & Stamp')}
            </div>
          </div>
        </div>
        <div className="pt-3 border-t-2 border-[#C7A76C]/70 flex flex-wrap justify-between items-center gap-2 text-[10px] text-[#5B6877]">
          <span>
            {clinicName}
            {address ? ` · ${address}` : ''}
          </span>
          {phone && <span className="font-mono" dir="ltr">{phone}</span>}
        </div>
      </div>
    </div>
  );
}
