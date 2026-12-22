import { useRef, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { formatMoney, formatShortDate, tr } from '../lib/i18n';
import { exportElementToPdf } from '../lib/pdfExport';
import type { InvoiceItem, Lang, PrescriptionLabTest, PrescriptionMedication, PrintDocPayload } from '../types';
import { ConsentSheet } from './ConsentSheet';
import { OdontogramPdfReport } from './OdontogramPdfReport';
import { PrescriptionSheet } from './PrescriptionSheet';
import { ToothMark } from './ToothLogo';

interface PrintStudioModalProps {
  lang: Lang;
  doc: PrintDocPayload | null;
  clinicSettings: Record<string, string>;
  onClose: () => void;
}

type PaperFormat = 'A4' | 'A5' | '80mm' | '58mm';

export function PrintStudioModal({ lang, doc, clinicSettings, onClose }: PrintStudioModalProps) {
  const defaultFmt = (clinicSettings.default_print_format as PaperFormat) || 'A4';
  const isOdontogram = doc?.kind === 'odontogram';
  const isPrescription = doc?.kind === 'prescription';
  const isConsent = doc?.kind === 'consent';
  const isLetterheadDoc = isPrescription || isConsent;
  const [format, setFormat] = useState<PaperFormat>(
    (isOdontogram || isLetterheadDoc) && (defaultFmt === '80mm' || defaultFmt === '58mm') ? 'A4' : defaultFmt,
  );
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  if (!doc) return null;

  const allowedFormats: PaperFormat[] = isOdontogram || isLetterheadDoc ? ['A4', 'A5'] : ['A4', 'A5', '80mm', '58mm'];
  const effectiveFormat: PaperFormat = allowedFormats.includes(format) ? format : 'A4';
  const isThermal = effectiveFormat === '80mm' || effectiveFormat === '58mm';

  const handleDownloadPdf = async () => {
    if (!sheetRef.current) return;
    setDownloadingPdf(true);
    try {
      const name =
        doc.kind === 'odontogram'
          ? `DR_MAYSAM_Odontogram_${doc.report.patient.patient_code}_${new Date().toISOString().slice(0, 10)}.pdf`
          : doc.kind === 'invoice'
          ? `DR_MAYSAM_Invoice_${doc.invoice.invoice_number}.pdf`
          : doc.kind === 'receipt'
          ? `DR_MAYSAM_Receipt_${doc.payment.receipt_number}.pdf`
          : doc.kind === 'prescription'
          ? `DR_MAYSAM_Rx_${doc.prescription.rx_number}.pdf`
          : doc.kind === 'consent'
          ? `DR_MAYSAM_Consent_${doc.issueDate}.pdf`
          : `DR_MAYSAM_Statement_${doc.patientCode}.pdf`;
      await exportElementToPdf(sheetRef.current, name);
    } finally {
      setDownloadingPdf(false);
    }
  };
  const widthClass =
    effectiveFormat === '58mm'
      ? 'max-w-[240px] p-3 text-[11px]'
      : effectiveFormat === '80mm'
      ? 'max-w-[320px] p-4 text-xs'
      : effectiveFormat === 'A5'
      ? 'max-w-[560px] p-6 text-sm'
      : 'max-w-[820px] p-10 text-sm';

  const clinicName = lang === 'ar'
    ? clinicSettings.clinic_name_ar || 'عيادة د. ميسم لطب وتجميل الأسنان'
    : clinicSettings.clinic_name_en || 'DR MAYSAM Dental Clinic';
  const address = lang === 'ar' ? clinicSettings.address_ar || '' : clinicSettings.address_en || '';
  const phone = clinicSettings.phone || '';

  return (
    <div className="fixed inset-0 z-50 bg-[#0F2A5C]/55 flex flex-col">
      {/* Control Bar */}
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-[#0F2A5C] text-white border-b border-white/15"
      >
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">
            {tr(lang, 'معاينة الطباعة وتصدير PDF', 'Print Preview & PDF Export')}
          </span>
          <div className="flex items-center gap-1 bg-white/10 p-1 rounded-md">
            {allowedFormats.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={`px-2.5 py-1 text-xs rounded font-mono transition-colors cursor-pointer ${
                  effectiveFormat === f ? 'bg-[#C7A76C] text-[#0F2A5C] font-semibold' : 'text-white/80 hover:text-white'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-white text-[#0F2A5C] hover:bg-[#F3F5F7] rounded-md cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{downloadingPdf ? tr(lang, 'جاري التصدير...', 'Generating...') : tr(lang, 'تحميل PDF مباشرة', 'Download PDF')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#C7A76C] hover:bg-[#D5B77E] text-[#0F2A5C] rounded-md cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{tr(lang, 'طباعة', 'Print')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Sheet Preview */}
      <div className="flex-1 overflow-auto p-6 lg:p-10 bg-[#DFE5EC] flex justify-center items-start">
        <div
          ref={sheetRef}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className={`print-sheet w-full bg-white text-[#29323D] border border-[#CBD4DF] rounded-md shadow-[0_12px_36px_rgba(15,42,92,0.14)] ${widthClass}`}
        >
          {/* Generic Letterhead for non-prescription / non-consent docs */}
          {!isLetterheadDoc && (
            <div className={`flex ${isThermal ? 'flex-col items-center text-center' : 'items-center justify-between'} pb-4 mb-5 border-b-2 border-[#174A78]`}>
              <div className={`flex ${isThermal ? 'flex-col items-center' : 'items-center gap-3'}`}>
                <ToothMark size={isThermal ? 32 : 44} variant="gold" />
                <div>
                  <div
                    className={`${isThermal ? 'text-lg' : 'text-2xl'} font-bold text-[#0F2A5C] leading-none`}
                    style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
                    dir="ltr"
                  >
                    DR MAYSAM
                  </div>
                  <div className="text-[11px] text-[#B4863A]" style={{ fontFamily: '"Pinyon Script", cursive' }} dir="ltr">
                    Where Beauty Meets Dentistry
                  </div>
                </div>
              </div>
              <div className={`${isThermal ? 'mt-2 text-center' : lang === 'ar' ? 'text-left' : 'text-right'} text-[11px] text-[#5B6877]`}>
                <div className="font-semibold text-[#29323D]">{clinicName}</div>
                <div>{address}</div>
                <div dir="ltr" className="font-mono">{phone}</div>
              </div>
            </div>
          )}

          {/* INVOICE */}
          {doc.kind === 'invoice' && (
            <>
              <div className="flex flex-wrap justify-between gap-2 mb-5">
                <div>
                  <div className="text-base font-bold text-[#174A78]">
                    {doc.invoice.doc_type === 'estimate'
                      ? tr(lang, 'تقدير تكلفة علاجية', 'Treatment Estimate')
                      : tr(lang, 'فاتورة علاج', 'Treatment Invoice')}
                  </div>
                  <div className="text-xs text-[#5B6877] mt-1">
                    {tr(lang, 'المريض:', 'Patient:')} <strong className="text-[#29323D]">{doc.patientName}</strong> ({doc.patientCode})
                  </div>
                </div>
                <div className={`text-xs text-[#5B6877] ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                  <div>
                    {tr(lang, 'الرقم:', 'No:')}{' '}
                    <span className="font-mono font-semibold text-[#29323D]">{doc.invoice.invoice_number}</span>
                  </div>
                  <div>{tr(lang, 'التاريخ:', 'Date:')} {formatShortDate(doc.invoice.issue_date, lang)}</div>
                </div>
              </div>

              <table className="w-full border-collapse mb-5">
                <thead>
                  <tr className="bg-[#F3F5F7] text-[#29323D] border-y border-[#E1E6EC]">
                    <th className={`py-2 px-2 font-semibold ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الإجراء', 'Procedure')}</th>
                    {!isThermal && <th className="py-2 px-2 text-center font-semibold">{tr(lang, 'الكمية', 'Qty')}</th>}
                    <th className={`py-2 px-2 font-semibold ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'المبلغ', 'Amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(JSON.parse(doc.invoice.items_json || '[]') as InvoiceItem[]).map((it, idx) => (
                    <tr key={idx} className="border-b border-[#E1E6EC]">
                      <td className="py-2.5 px-2">
                        <div>{it.description}</div>
                        {it.fdi && <div className="text-[11px] text-[#5B6877] font-mono">FDI {it.fdi}</div>}
                      </td>
                      {!isThermal && <td className="py-2.5 px-2 text-center tabular-nums">{it.qty}</td>}
                      <td className={`py-2.5 px-2 font-mono tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                        {formatMoney(it.qty * it.unitPrice, doc.invoice.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-col items-end gap-1.5 text-xs border-t border-[#E1E6EC] pt-3">
                <div className="flex justify-between w-full max-w-[240px]">
                  <span className="text-[#5B6877]">{tr(lang, 'المجموع الفرعي:', 'Subtotal:')}</span>
                  <span className="font-mono tabular-nums">{formatMoney(doc.invoice.subtotal, doc.invoice.currency)}</span>
                </div>
                {doc.invoice.discount > 0 && (
                  <div className="flex justify-between w-full max-w-[240px] text-[#2E9D72]">
                    <span>{tr(lang, 'الخصم:', 'Discount:')}</span>
                    <span className="font-mono tabular-nums">-{formatMoney(doc.invoice.discount, doc.invoice.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between w-full max-w-[240px] text-sm font-bold text-[#0F2A5C] pt-1.5 border-t border-[#E1E6EC]">
                  <span>{tr(lang, 'الإجمالي:', 'Total:')}</span>
                  <span className="font-mono tabular-nums">{formatMoney(doc.invoice.total, doc.invoice.currency)}</span>
                </div>
                <div className="flex justify-between w-full max-w-[240px] text-[#2E9D72]">
                  <span>{tr(lang, 'المدفوع:', 'Paid:')}</span>
                  <span className="font-mono tabular-nums">{formatMoney(doc.invoice.paid_amount, doc.invoice.currency)}</span>
                </div>
                <div className="flex justify-between w-full max-w-[240px] font-semibold text-[#D9534F]">
                  <span>{tr(lang, 'المتبقي:', 'Balance Due:')}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(Math.max(0, doc.invoice.total - doc.invoice.paid_amount), doc.invoice.currency)}
                  </span>
                </div>
              </div>
              {doc.invoice.notes && (
                <p className="mt-4 pt-3 border-t border-[#E1E6EC] text-xs text-[#5B6877]">{doc.invoice.notes}</p>
              )}
            </>
          )}

          {/* RECEIPT */}
          {doc.kind === 'receipt' && (
            <div className="space-y-4">
              <div className="text-center">
                <div className="text-base font-bold text-[#174A78]">{tr(lang, 'إيصال دفع / سند قبض', 'Payment Receipt')}</div>
                <div className="font-mono text-xs text-[#5B6877] mt-0.5">{doc.payment.receipt_number}</div>
              </div>
              <div className="space-y-2 border-y border-[#E1E6EC] py-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5B6877]">{tr(lang, 'استلمنا من:', 'Received From:')}</span>
                  <strong className="text-[#29323D]">{doc.patientName} ({doc.patientCode})</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5B6877]">{tr(lang, 'التاريخ:', 'Date:')}</span>
                  <span>{formatShortDate(doc.payment.payment_date, lang)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5B6877]">{tr(lang, 'طريقة الدفع:', 'Method:')}</span>
                  <span>{doc.payment.method}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-[#2E9D72] pt-2 border-t border-[#F0F2F5]">
                  <span>{tr(lang, 'المبلغ المقبوض:', 'Amount Received:')}</span>
                  <span className="font-mono tabular-nums">{formatMoney(doc.payment.amount, doc.payment.currency)}</span>
                </div>
              </div>
              {doc.payment.notes && <div className="text-xs text-[#5B6877]">{doc.payment.notes}</div>}
              <div className="text-[11px] text-[#5B6877] pt-4 flex justify-between">
                <span>{tr(lang, 'المستلم:', 'Received by:')} {doc.payment.received_by}</span>
                <span>{tr(lang, 'التوقيع:', 'Signature:')} _________</span>
              </div>
            </div>
          )}

          {/* PRESCRIPTION & LAB REQUEST — BESPOKE BRANDED PAD */}
          {doc.kind === 'prescription' && (() => {
            const meds = (() => {
              try {
                return JSON.parse(doc.prescription.medications_json || '[]') as PrescriptionMedication[];
              } catch {
                return [];
              }
            })();
            const labs = (() => {
              try {
                return JSON.parse(doc.prescription.lab_tests_json || '[]') as PrescriptionLabTest[];
              } catch {
                return [];
              }
            })();
            return (
              <PrescriptionSheet
                lang={lang}
                rxNumber={doc.prescription.rx_number}
                issueDate={doc.prescription.issue_date}
                doctorName={doc.prescription.doctor_name || 'Dr. Maysam Alhaj Hamdo'}
                diagnosis={doc.prescription.diagnosis}
                instructions={doc.prescription.instructions}
                patientName={doc.patientName}
                patientCode={doc.patientCode}
                patientPhone={doc.patientPhone}
                patientAge={doc.patientAge}
                patientGender={doc.patientGender}
                medications={meds}
                labTests={labs}
                clinicSettings={clinicSettings}
                compact={effectiveFormat === 'A5'}
              />
            );
          })()}

          {/* INFORMED CONSENT FORM */}
          {doc.kind === 'consent' && (
            <ConsentSheet
              lang={lang}
              consentNumber={doc.consentNumber}
              title={doc.title}
              procedureLabel={doc.procedureLabel}
              clauses={doc.clauses}
              toothRef={doc.toothRef}
              extraNotes={doc.extraNotes}
              issueDate={doc.issueDate}
              doctorName={doc.doctorName}
              patientName={doc.patientName}
              patientCode={doc.patientCode}
              patientPhone={doc.patientPhone}
              patientAge={doc.patientAge}
              patientGender={doc.patientGender}
              patientSignatureData={doc.patientSignatureData}
              clinicSettings={clinicSettings}
              compact={effectiveFormat === 'A5'}
            />
          )}

          {/* PATIENT STATEMENT */}
          {doc.kind === 'statement' && (
            <div className="space-y-4">
              <div className="flex justify-between">
                <div>
                  <div className="text-base font-bold text-[#174A78]">{tr(lang, 'كشف حساب المريض', 'Patient Account Statement')}</div>
                  <div className="text-xs text-[#5B6877] mt-1">
                    <strong>{doc.patientName}</strong> ({doc.patientCode})
                  </div>
                </div>
                <div className="text-xs text-[#5B6877]">{formatShortDate(new Date().toISOString(), lang)}</div>
              </div>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F3F5F7] border-y border-[#E1E6EC]">
                    <th className={`py-2 px-2 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المرجع', 'Ref')}</th>
                    <th className={`py-2 px-2 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                    <th className={`py-2 px-2 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'المبلغ', 'Amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.invoices.map((inv) => (
                    <tr key={inv.id} className="border-b border-[#E1E6EC]">
                      <td className="py-2 px-2 font-mono">{inv.invoice_number} ({tr(lang, 'فاتورة', 'Invoice')})</td>
                      <td className="py-2 px-2">{formatShortDate(inv.issue_date, lang)}</td>
                      <td className={`py-2 px-2 font-mono tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                        {formatMoney(inv.total, inv.currency)}
                      </td>
                    </tr>
                  ))}
                  {doc.payments.map((py) => (
                    <tr key={py.id} className="border-b border-[#E1E6EC] text-[#2E9D72]">
                      <td className="py-2 px-2 font-mono">{py.receipt_number} ({tr(lang, 'دفعة', 'Payment')})</td>
                      <td className="py-2 px-2">{formatShortDate(py.payment_date, lang)}</td>
                      <td className={`py-2 px-2 font-mono tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                        -{formatMoney(py.amount, py.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* FDI ODONTOGRAM & TREATMENT SUMMARY */}
          {doc.kind === 'odontogram' && (
            <div className="overflow-x-auto">
              <OdontogramPdfReport
                lang={lang}
                report={doc.report}
                clinicSettings={clinicSettings}
                includeLetterhead={false}
              />
            </div>
          )}

          {/* Footer */}
          <div className="mt-6 pt-3 border-t border-[#E1E6EC] text-center text-[10px] text-[#8A97A8]">
            DR MAYSAM Dental Clinic · {clinicSettings.tagline || 'Where Beauty Meets Dentistry'}
          </div>
        </div>
      </div>
    </div>
  );
}
