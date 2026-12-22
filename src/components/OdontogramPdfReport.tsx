import { TOOTH_CONDITION_META, formatMoney, formatShortDate, tr } from '../lib/i18n';
import { TOOTH_SHORT_CODES, getToothGeometry } from '../lib/toothAtlas';
import type { Lang, OdontogramReportData, ToothCondition, ToothRecord } from '../types';
import { ToothMark } from './ToothLogo';

const UPPER_PERM = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER_PERM = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const UPPER_DECID = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
const LOWER_DECID = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];

const LEGEND_CONDITIONS: ToothCondition[] = [
  'healthy',
  'caries',
  'filling',
  'crown',
  'bridge',
  'implant',
  'root_canal',
  'extraction',
  'missing',
  'periodontal',
];

function PdfToothSvg({
  fdi,
  isUpper,
  record,
  compact = false,
}: {
  fdi: number;
  isUpper: boolean;
  record?: ToothRecord;
  compact?: boolean;
}) {
  const status: ToothCondition = record?.status || 'healthy';
  const meta = TOOTH_CONDITION_META[status];
  const geo = getToothGeometry(fdi, status, compact);
  const shortCode = TOOTH_SHORT_CODES[status];

  const crownTint =
    status === 'caries'
      ? 'rgba(217, 83, 79, 0.34)'
      : status === 'filling'
      ? 'rgba(23, 74, 120, 0.28)'
      : status === 'crown'
      ? 'rgba(199, 167, 108, 0.38)'
      : status === 'bridge'
      ? 'rgba(99, 102, 241, 0.3)'
      : status === 'extraction'
      ? 'rgba(217, 83, 79, 0.24)'
      : 'transparent';

  const w = Math.max(20, Math.round(geo.width * 0.92));
  const h = Math.max(40, Math.round(geo.height * 0.92));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '1px 1px' }}>
      {isUpper && (
        <span
          style={{
            fontSize: 8.5,
            fontFamily: 'ui-monospace, monospace',
            fontWeight: 700,
            color: status !== 'healthy' ? '#0F2A5C' : '#5B6877',
            lineHeight: 1,
          }}
        >
          {fdi}
        </span>
      )}
      <div style={{ position: 'relative', width: w, height: h, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img
          src={geo.src}
          alt={`FDI ${fdi}`}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            transform: `scale(${geo.flipX ? -1 : 1}, ${geo.flipY ? -1 : 1})`,
            mixBlendMode: 'multiply',
            opacity: status === 'missing' ? 0.2 : 1,
            filter: status === 'missing' ? 'grayscale(1)' : 'none',
          }}
        />
        {status === 'missing' && (
          <div
            style={{
              position: 'absolute',
              inset: '4px 2px',
              border: '1px dashed #9AA6B4',
              borderRadius: 3,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 9,
              fontWeight: 700,
              color: '#6B7888',
            }}
          >
            ×
          </div>
        )}
        {crownTint !== 'transparent' && status !== 'missing' && (
          <div
            style={{
              position: 'absolute',
              left: 2,
              right: 2,
              height: '44%',
              borderRadius: 3,
              backgroundColor: crownTint,
              ...(isUpper ? { bottom: 2 } : { top: 2 }),
            }}
          />
        )}
        {status === 'root_canal' && (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              marginLeft: -1.5,
              width: 3,
              height: '52%',
              borderRadius: 2,
              backgroundColor: '#E6A23C',
              ...(isUpper ? { top: 4 } : { bottom: 4 }),
            }}
          />
        )}
        {status === 'periodontal' && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              height: 3,
              borderRadius: 2,
              backgroundColor: 'rgba(224,106,118,0.85)',
              ...(isUpper ? { bottom: '42%' } : { top: '42%' }),
            }}
          />
        )}
        {status === 'extraction' && (
          <svg
            viewBox="0 0 40 40"
            style={{
              position: 'absolute',
              left: '50%',
              marginLeft: -10,
              width: 20,
              height: 20,
              ...(isUpper ? { bottom: 4 } : { top: 4 }),
            }}
          >
            <line x1="7" y1="7" x2="33" y2="33" stroke="#D9534F" strokeWidth="4" strokeLinecap="round" />
            <line x1="33" y1="7" x2="7" y2="33" stroke="#D9534F" strokeWidth="4" strokeLinecap="round" />
          </svg>
        )}
      </div>
      <div style={{ height: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {shortCode && (
          <span
            style={{
              fontSize: 7.5,
              fontFamily: 'ui-monospace, monospace',
              fontWeight: 700,
              color: status === 'crown' ? '#7A5B1F' : meta.stroke,
              lineHeight: 1,
            }}
          >
            {shortCode}
          </span>
        )}
      </div>
      {!isUpper && (
        <span
          style={{
            fontSize: 8.5,
            fontFamily: 'ui-monospace, monospace',
            fontWeight: 700,
            color: status !== 'healthy' ? '#0F2A5C' : '#5B6877',
            lineHeight: 1,
          }}
        >
          {fdi}
        </span>
      )}
    </div>
  );
}

interface OdontogramPdfReportProps {
  lang: Lang;
  report: OdontogramReportData;
  clinicSettings: Record<string, string>;
  includeLetterhead?: boolean;
}

export function OdontogramPdfReport({
  lang,
  report,
  clinicSettings,
  includeLetterhead = true,
}: OdontogramPdfReportProps) {
  const { patient, medicalHistory, teeth, conditions, treatments, plans } = report;
  const isRtl = lang === 'ar';
  const toothMap = new Map<number, ToothRecord>();
  for (const t of teeth) toothMap.set(t.fdi_number, t);

  const hasDeciduous = teeth.some((t) => t.fdi_number >= 51) || conditions.some((c) => c.fdi_number >= 51);
  const clinicName = isRtl
    ? clinicSettings.clinic_name_ar || 'عيادة د. ميسم لطب وتجميل الأسنان'
    : clinicSettings.clinic_name_en || 'DR MAYSAM Dental Clinic';
  const address = isRtl ? clinicSettings.address_ar || '' : clinicSettings.address_en || '';
  const phone = clinicSettings.phone || '';
  const hasAllergy =
    medicalHistory?.allergies &&
    medicalHistory.allergies.trim() !== '' &&
    medicalHistory.allergies.trim() !== 'لا يوجد' &&
    medicalHistory.allergies.trim().toLowerCase() !== 'none';
  const hasChronic =
    medicalHistory?.chronic_diseases &&
    medicalHistory.chronic_diseases.trim() !== '' &&
    medicalHistory.chronic_diseases.trim() !== 'لا يوجد' &&
    medicalHistory.chronic_diseases.trim().toLowerCase() !== 'none';

  const statusText = (s: string) => {
    if (s === 'completed') return tr(lang, 'مكتمل', 'Completed');
    if (s === 'in_progress') return tr(lang, 'قيد التنفيذ', 'In Progress');
    if (s === 'active') return tr(lang, 'فعالة', 'Active');
    if (s === 'scheduled') return tr(lang, 'مجدول', 'Scheduled');
    if (s === 'cancelled') return tr(lang, 'ملغي', 'Cancelled');
    return tr(lang, 'مخطط', 'Planned');
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{
        width: '740px',
        backgroundColor: '#FFFFFF',
        color: '#29323D',
        fontFamily: '"Tajawal", "Segoe UI", Arial, sans-serif',
        fontSize: '11.5px',
        lineHeight: 1.5,
        boxSizing: 'border-box',
        padding: includeLetterhead ? '28px 30px' : '0',
      }}
    >
      {includeLetterhead && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: '14px',
            marginBottom: '16px',
            borderBottom: '2px solid #174A78',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <ToothMark size={42} variant="gold" />
            <div>
              <div
                style={{
                  fontSize: '22px',
                  fontWeight: 700,
                  color: '#0F2A5C',
                  lineHeight: 1,
                  fontFamily: '"Cormorant Garamond", Georgia, serif',
                }}
                dir="ltr"
              >
                DR MAYSAM
              </div>
              <div
                style={{
                  fontSize: '11px',
                  color: '#B4863A',
                  fontFamily: '"Pinyon Script", cursive',
                }}
                dir="ltr"
              >
                Where Beauty Meets Dentistry
              </div>
            </div>
          </div>
          <div style={{ textAlign: isRtl ? 'left' : 'right', fontSize: '10.5px', color: '#5B6877' }}>
            <div style={{ fontWeight: 700, color: '#29323D', fontSize: '11.5px' }}>{clinicName}</div>
            {address && <div>{address}</div>}
            {phone && (
              <div dir="ltr" style={{ fontFamily: 'ui-monospace, monospace' }}>
                {phone}
              </div>
            )}
          </div>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '12px',
          padding: '10px 14px',
          backgroundColor: '#F3F6FA',
          border: '1px solid #D8E1EC',
          borderRadius: '6px',
        }}
      >
        <div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F2A5C' }}>
            {tr(lang, 'تقرير المخطط السني FDI وملخص العلاجات', 'FDI Odontogram & Treatment Summary Report')}
          </div>
          <div style={{ fontSize: '10px', color: '#5B6877', marginTop: '2px' }}>
            {tr(lang, 'نظام الترقيم الدولي للأسنان — نسخة رسمية من ملف المريض', 'International FDI Tooth Notation — Official Patient Record')}
          </div>
        </div>
        <div style={{ textAlign: isRtl ? 'left' : 'right', fontSize: '10.5px', color: '#5B6877' }}>
          <div>{tr(lang, 'تاريخ التقرير:', 'Report Date:')}</div>
          <div style={{ fontWeight: 700, color: '#0F2A5C', fontFamily: 'ui-monospace, monospace' }}>
            {formatShortDate(new Date().toISOString(), lang)}
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
        <div style={{ border: '1px solid #E1E6EC', borderRadius: '6px', padding: '10px 12px', backgroundColor: '#FFFFFF' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, color: '#174A78', marginBottom: '4px' }}>
            {tr(lang, 'بيانات المريض', 'Patient Information')}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: '10px', rowGap: '2px', fontSize: '11px' }}>
            <span style={{ color: '#5B6877' }}>{tr(lang, 'الاسم:', 'Name:')}</span>
            <strong style={{ color: '#0F2A5C' }}>{patient.full_name}</strong>
            <span style={{ color: '#5B6877' }}>{tr(lang, 'رقم الملف:', 'Code:')}</span>
            <span style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 600 }}>{patient.patient_code}</span>
            <span style={{ color: '#5B6877' }}>{tr(lang, 'الهاتف:', 'Phone:')}</span>
            <span dir="ltr" style={{ fontFamily: 'ui-monospace, monospace', textAlign: isRtl ? 'right' : 'left' }}>
              {patient.phone}
            </span>
            {patient.birth_date && (
              <>
                <span style={{ color: '#5B6877' }}>{tr(lang, 'تاريخ الميلاد:', 'DOB:')}</span>
                <span style={{ fontFamily: 'ui-monospace, monospace' }}>{patient.birth_date}</span>
              </>
            )}
          </div>
        </div>

        <div
          style={{
            border: hasAllergy ? '1px solid #E5A09E' : '1px solid #E1E6EC',
            borderRadius: '6px',
            padding: '10px 12px',
            backgroundColor: hasAllergy ? '#FDF4F4' : '#FAFBFD',
          }}
        >
          <div style={{ fontSize: '10px', fontWeight: 700, color: hasAllergy ? '#B83935' : '#174A78', marginBottom: '4px' }}>
            {tr(lang, 'التنبيهات والتاريخ الطبي', 'Medical Alerts & History')}
          </div>
          <div style={{ fontSize: '10.5px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
            <div>
              <span style={{ color: '#5B6877' }}>{tr(lang, 'الحساسية:', 'Allergies:')} </span>
              <strong style={{ color: hasAllergy ? '#B83935' : '#29323D' }}>
                {medicalHistory?.allergies || tr(lang, 'لا يوجد', 'None')}
              </strong>
            </div>
            <div>
              <span style={{ color: '#5B6877' }}>{tr(lang, 'الأمراض المزمنة:', 'Chronic:')} </span>
              <strong style={{ color: hasChronic ? '#0F2A5C' : '#29323D' }}>
                {medicalHistory?.chronic_diseases || tr(lang, 'لا يوجد', 'None')}
              </strong>
            </div>
            <div>
              <span style={{ color: '#5B6877' }}>{tr(lang, 'الأدوية الحالية:', 'Medications:')} </span>
              <span>{medicalHistory?.medications || tr(lang, 'لا يوجد', 'None')}</span>
            </div>
            {medicalHistory?.blood_group && (
              <div>
                <span style={{ color: '#5B6877' }}>{tr(lang, 'فصيلة الدم:', 'Blood Group:')} </span>
                <strong style={{ fontFamily: 'ui-monospace, monospace' }}>{medicalHistory.blood_group}</strong>
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ border: '1px solid #E1E6EC', borderRadius: '6px', padding: '12px', marginBottom: '12px', backgroundColor: '#FFFFFF' }}>
        <div style={{ fontSize: '11px', fontWeight: 700, color: '#0F2A5C', marginBottom: '8px', display: 'flex', justifyContent: 'space-between' }}>
          <span>{tr(lang, 'المخطط السني الدائم (FDI — 32 سناً)', 'Permanent Dentition Chart (FDI — 32 Teeth)')}</span>
          <span style={{ fontSize: '10px', fontWeight: 500, color: '#5B6877' }}>
            {tr(lang, 'الأسنان المُسجّلة:', 'Charted Teeth:')} {teeth.filter((t) => t.status !== 'healthy').length}
          </span>
        </div>

        <div dir="ltr" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
          <div style={{ fontSize: '9.5px', color: '#5B6877', fontWeight: 600 }}>
            {tr(lang, 'الفك العلوي (Maxillary)', 'Maxillary Arch (Upper)')}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '2px', paddingBottom: '8px', borderBottom: '1px dashed #CBD4DF', width: '100%' }}>
            {UPPER_PERM.map((fdi) => (
              <PdfToothSvg key={fdi} fdi={fdi} isUpper record={toothMap.get(fdi)} />
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', gap: '2px', paddingTop: '4px', width: '100%' }}>
            {LOWER_PERM.map((fdi) => (
              <PdfToothSvg key={fdi} fdi={fdi} isUpper={false} record={toothMap.get(fdi)} />
            ))}
          </div>
          <div style={{ fontSize: '9.5px', color: '#5B6877', fontWeight: 600 }}>
            {tr(lang, 'الفك السفلي (Mandibular)', 'Mandibular Arch (Lower)')}
          </div>
        </div>

        {hasDeciduous && (
          <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #E1E6EC' }}>
            <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#0F2A5C', marginBottom: '6px' }}>
              {tr(lang, 'الأسنان اللبنية (FDI — 20 سناً)', 'Deciduous Dentition (FDI — 20 Teeth)')}
            </div>
            <div dir="ltr" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '4px', borderBottom: '1px dashed #CBD4DF', paddingBottom: '4px' }}>
                {UPPER_DECID.map((fdi) => (
                  <PdfToothSvg key={fdi} fdi={fdi} isUpper record={toothMap.get(fdi)} compact />
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '4px', paddingTop: '2px' }}>
                {LOWER_DECID.map((fdi) => (
                  <PdfToothSvg key={fdi} fdi={fdi} isUpper={false} record={toothMap.get(fdi)} compact />
                ))}
              </div>
            </div>
          </div>
        )}

        <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #E1E6EC', display: 'flex', flexWrap: 'wrap', gap: '8px 14px', fontSize: '9.5px' }}>
          {LEGEND_CONDITIONS.map((c) => (
            <div key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#5B6877' }}>
              <span
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '999px',
                  backgroundColor: TOOTH_CONDITION_META[c].fill,
                  border: `1px solid ${TOOTH_CONDITION_META[c].stroke}`,
                  display: 'inline-block',
                }}
              />
              <span>{TOOTH_CONDITION_META[c][lang]}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: '12px' }}>
        <div style={{ fontSize: '12px', fontWeight: 700, color: '#0F2A5C', marginBottom: '6px' }}>
          {tr(lang, 'سجل الحالات السنية المسجلة', 'Recorded Dental Chart Conditions')}
        </div>
        {conditions.length === 0 ? (
          <div style={{ padding: '10px', border: '1px solid #E1E6EC', borderRadius: '6px', color: '#5B6877', fontSize: '10.5px' }}>
            {tr(lang, 'لا توجد حالات مسجلة على المخطط السني حتى الآن.', 'No charted tooth conditions recorded yet.')}
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px', border: '1px solid #E1E6EC' }}>
            <thead>
              <tr style={{ backgroundColor: '#F3F5F7', borderBottom: '1px solid #E1E6EC', color: '#29323D' }}>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'السن', 'FDI')}</th>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'السطح', 'Surface')}</th>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'الحالة / الإجراء', 'Condition / Procedure')}</th>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'الطبيب', 'Doctor')}</th>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'التاريخ', 'Date')}</th>
              </tr>
            </thead>
            <tbody>
              {conditions.map((c) => {
                const meta = TOOTH_CONDITION_META[c.condition_type];
                return (
                  <tr key={c.id} style={{ borderBottom: '1px solid #EDF0F4' }}>
                    <td style={{ padding: '5px 8px', fontFamily: 'ui-monospace, monospace', fontWeight: 700, color: '#174A78' }}>{c.fdi_number}</td>
                    <td style={{ padding: '5px 8px', fontFamily: 'ui-monospace, monospace' }}>{c.surface}</td>
                    <td style={{ padding: '5px 8px' }}>
                      <strong style={{ color: '#29323D' }}>{meta ? meta[lang] : c.condition_type}</strong>
                      {c.procedure_label ? ` — ${c.procedure_label}` : ''}
                      {c.notes && <div style={{ fontSize: '9.5px', color: '#6E7A89' }}>{c.notes}</div>}
                    </td>
                    <td style={{ padding: '5px 8px', color: '#5B6877' }}>{c.doctor_name}</td>
                    <td style={{ padding: '5px 8px', fontFamily: 'ui-monospace, monospace', color: '#5B6877' }}>
                      {formatShortDate(c.recorded_at, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ marginBottom: '12px' }}>
        <div style={{ fontSize: '12px', fontWeight: 700, color: '#0F2A5C', marginBottom: '6px' }}>
          {tr(lang, 'ملخص العلاجات المنفّذة والمجدولة', 'Treatments Summary')}
        </div>
        {treatments.length === 0 ? (
          <div style={{ padding: '10px', border: '1px solid #E1E6EC', borderRadius: '6px', color: '#5B6877', fontSize: '10.5px' }}>
            {tr(lang, 'لا توجد علاجات مسجلة لهذا المريض.', 'No treatments recorded for this patient.')}
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px', border: '1px solid #E1E6EC' }}>
            <thead>
              <tr style={{ backgroundColor: '#F3F5F7', borderBottom: '1px solid #E1E6EC', color: '#29323D' }}>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'الإجراء', 'Procedure')}</th>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'السن', 'FDI')}</th>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'الحالة', 'Status')}</th>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'right' : 'left' }}>{tr(lang, 'التاريخ', 'Date')}</th>
                <th style={{ padding: '6px 8px', textAlign: isRtl ? 'left' : 'right' }}>{tr(lang, 'التكلفة', 'Fee')}</th>
              </tr>
            </thead>
            <tbody>
              {treatments.map((t) => (
                <tr key={t.id} style={{ borderBottom: '1px solid #EDF0F4' }}>
                  <td style={{ padding: '5px 8px', fontWeight: 600 }}>
                    {t.procedure_name}
                    {t.notes && <div style={{ fontSize: '9.5px', fontWeight: 400, color: '#6E7A89' }}>{t.notes}</div>}
                  </td>
                  <td style={{ padding: '5px 8px', fontFamily: 'ui-monospace, monospace' }}>{t.fdi_number || '—'}</td>
                  <td style={{ padding: '5px 8px', color: t.status === 'completed' ? '#2E9D72' : '#174A78' }}>{statusText(t.status)}</td>
                  <td style={{ padding: '5px 8px', fontFamily: 'ui-monospace, monospace', color: '#5B6877' }}>
                    {formatShortDate(t.treatment_date, lang)}
                  </td>
                  <td style={{ padding: '5px 8px', fontFamily: 'ui-monospace, monospace', textAlign: isRtl ? 'left' : 'right' }}>
                    {formatMoney(t.price, t.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {plans.length > 0 && (
        <div style={{ marginBottom: '14px' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#0F2A5C', marginBottom: '6px' }}>
            {tr(lang, 'خطط العلاج المعتمدة', 'Treatment Plans')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {plans.map((pl) => {
              const completed = pl.sessions?.filter((s) => s.status === 'completed').length || 0;
              const total = pl.sessions?.length || 0;
              return (
                <div key={pl.id} style={{ border: '1px solid #E1E6EC', borderRadius: '6px', padding: '9px 12px', backgroundColor: '#FAFBFD' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <strong style={{ color: '#0F2A5C' }}>{pl.title}</strong>
                    <span style={{ fontSize: '10px', color: '#174A78', fontWeight: 600 }}>
                      {statusText(pl.status)} · {completed}/{total} {tr(lang, 'جلسات', 'sessions')}
                    </span>
                  </div>
                  <div style={{ fontSize: '10px', color: '#5B6877', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                    <span>{pl.diagnosis}</span>
                    <span style={{ fontFamily: 'ui-monospace, monospace', color: '#29323D' }}>
                      {tr(lang, 'الإجمالي:', 'Total:')} {formatMoney(pl.total_cost, pl.currency)} · {tr(lang, 'المدفوع:', 'Paid:')}{' '}
                      {formatMoney(pl.paid_amount, pl.currency)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ marginTop: '18px', paddingTop: '12px', borderTop: '1px solid #E1E6EC', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: '10.5px' }}>
        <div style={{ color: '#5B6877' }}>
          <div>{tr(lang, 'تم إصدار هذا التقرير من نظام DR MAYSAM لإدارة عيادة الأسنان.', 'Issued by DR MAYSAM Dental Clinic Management System.')}</div>
          <div style={{ fontSize: '9.5px', color: '#8A97A8', marginTop: '2px' }}>
            {clinicSettings.tagline || 'Where Beauty Meets Dentistry'}
          </div>
        </div>
        <div style={{ textAlign: 'center', minWidth: '160px' }}>
          <div style={{ fontWeight: 700, color: '#0F2A5C' }}>
            {isRtl ? 'د. ميسم الأحمد' : 'Dr. Maysam Al-Ahmad'}
          </div>
          <div style={{ marginTop: '22px', borderTop: '1px solid #5B6877', paddingTop: '3px', fontSize: '9.5px', color: '#5B6877' }}>
            {tr(lang, 'توقيع الطبيب والختم', 'Doctor Signature & Stamp')}
          </div>
        </div>
      </div>
    </div>
  );
}
