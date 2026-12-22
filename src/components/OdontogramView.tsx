import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ClipboardPlus,
  FileDown,
  FileImage,
  History,
  Plus,
  Printer,
  Receipt,
  Stethoscope,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { FieldPresetsMap } from '../../shared/presets';
import { apiFetch } from '../lib/api';
import { TOOTH_CONDITION_META, formatMoney, formatShortDate, tr } from '../lib/i18n';
import { exportElementToPdf } from '../lib/pdfExport';
import { TOOTH_ATLAS_IMAGES, TOOTH_SHORT_CODES, getToothGeometry, getToothLabel } from '../lib/toothAtlas';
import type {
  Attachment,
  CatalogItem,
  DentalConditionEntry,
  Invoice,
  Lang,
  MedicalHistory,
  NavModule,
  OdontogramReportData,
  Patient,
  PrintDocPayload,
  ToothCondition,
  ToothRecord,
  Treatment,
  TreatmentPlan,
} from '../types';
import { OdontogramPdfReport } from './OdontogramPdfReport';
import PresetChips from './PresetChips';

const UPPER_PERM = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER_PERM = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const UPPER_DECID = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
const LOWER_DECID = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];

const CONDITIONS: ToothCondition[] = [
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

const SURFACES: Array<{ key: 'whole' | 'O' | 'M' | 'D' | 'B' | 'L'; ar: string; en: string }> = [
  { key: 'whole', ar: 'كامل السن', en: 'Whole Tooth' },
  { key: 'O', ar: 'إطباقي / قاطع (O)', en: 'Occlusal (O)' },
  { key: 'M', ar: 'إنسي (M)', en: 'Mesial (M)' },
  { key: 'D', ar: 'وحشي (D)', en: 'Distal (D)' },
  { key: 'B', ar: 'دهليزي (B)', en: 'Buccal (B)' },
  { key: 'L', ar: 'لساني (L)', en: 'Lingual (L)' },
];

interface OdontogramViewProps {
  lang: Lang;
  patients: Patient[];
  fixedPatientId?: string;
  clinicSettings?: Record<string, string>;
  presets?: FieldPresetsMap;
  onPrintDoc?: (doc: PrintDocPayload) => void;
  onNavigate?: (nav: NavModule) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function RealisticToothUnit({
  fdi,
  isUpper,
  record,
  selected,
  dimmed,
  onClick,
}: {
  fdi: number;
  isUpper: boolean;
  record?: ToothRecord;
  selected: boolean;
  dimmed: boolean;
  onClick: () => void;
}) {
  const status: ToothCondition = record?.status || 'healthy';
  const meta = TOOTH_CONDITION_META[status];
  const geo = getToothGeometry(fdi, status, false);
  const shortCode = TOOTH_SHORT_CODES[status];

  let surfaces: Record<string, ToothCondition> = {};
  if (record?.surfaces_json) {
    try {
      surfaces = JSON.parse(record.surfaces_json) as Record<string, ToothCondition>;
    } catch {
      surfaces = {};
    }
  }

  const transformStyle = `scale(${geo.flipX ? -1 : 1}, ${geo.flipY ? -1 : 1})`;

  const crownTint =
    status === 'caries'
      ? 'rgba(217, 83, 79, 0.32)'
      : status === 'filling'
      ? 'rgba(23, 74, 120, 0.28)'
      : status === 'crown'
      ? 'rgba(199, 167, 108, 0.36)'
      : status === 'bridge'
      ? 'rgba(99, 102, 241, 0.28)'
      : status === 'extraction'
      ? 'rgba(217, 83, 79, 0.24)'
      : 'transparent';

  return (
    <button
      type="button"
      onClick={onClick}
      title={`FDI ${fdi} — ${meta.ar} / ${meta.en}`}
      className={`group relative flex flex-col items-center justify-between px-0.5 py-1 rounded-md border transition-all duration-150 cursor-pointer shrink-0 select-none ${
        selected
          ? 'bg-[#EAF1F8] border-[#174A78] shadow-sm z-10'
          : 'bg-transparent border-transparent hover:bg-[#F6F8FB] hover:border-[#D4DCE6]'
      } ${dimmed ? 'opacity-25' : 'opacity-100'}`}
    >
      {isUpper && (
        <span
          className={`text-[10px] font-mono tabular-nums font-semibold leading-none mb-1 ${
            selected ? 'text-[#0F2A5C]' : status !== 'healthy' ? 'text-[#174A78]' : 'text-[#5B6877]'
          }`}
        >
          {fdi}
        </span>
      )}

      {/* Realistic Anatomical Specimen Container */}
      <div
        className="relative flex items-center justify-center"
        style={{ width: geo.width, height: geo.height }}
      >
        <img
          src={geo.src}
          alt={`Tooth ${fdi}`}
          draggable={false}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-contain pointer-events-none transition-transform duration-150 ${
            selected ? 'scale-105' : 'group-hover:scale-105'
          } ${status === 'missing' ? 'grayscale opacity-20' : ''}`}
          style={{
            transform: transformStyle,
            mixBlendMode: 'multiply',
          }}
        />

        {/* Missing dashed socket outline */}
        {status === 'missing' && (
          <div className="absolute inset-x-1 inset-y-2 rounded border border-dashed border-[#9AA6B4] flex items-center justify-center pointer-events-none">
            <span className="text-[10px] font-mono font-bold text-[#6B7888]">×</span>
          </div>
        )}

        {/* Translucent clinical crown overlay */}
        {crownTint !== 'transparent' && status !== 'missing' && (
          <div
            className={`absolute inset-x-1 pointer-events-none rounded-md ${
              isUpper ? 'bottom-0.5 h-[44%]' : 'top-0.5 h-[44%]'
            }`}
            style={{ backgroundColor: crownTint }}
          />
        )}

        {/* Root canal line indicator along the real root */}
        {status === 'root_canal' && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 w-[3px] rounded-full bg-[#E6A23C] shadow-[0_0_2px_rgba(0,0,0,0.2)] pointer-events-none ${
              isUpper ? 'top-1.5 h-[52%]' : 'bottom-1.5 h-[52%]'
            }`}
          />
        )}

        {/* Periodontal gingival line indicator */}
        {status === 'periodontal' && (
          <div
            className={`absolute inset-x-0 h-[4px] rounded-full bg-[#E06A76]/85 pointer-events-none ${
              isUpper ? 'bottom-[42%]' : 'top-[42%]'
            }`}
          />
        )}

        {/* Extraction X mark */}
        {status === 'extraction' && (
          <svg
            viewBox="0 0 40 40"
            className={`absolute inset-x-0 mx-auto w-7 h-7 pointer-events-none ${
              isUpper ? 'bottom-1' : 'top-1'
            }`}
          >
            <line x1="7" y1="7" x2="33" y2="33" stroke="#D9534F" strokeWidth="3.5" strokeLinecap="round" />
            <line x1="33" y1="7" x2="7" y2="33" stroke="#D9534F" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        )}

        {/* Surface lesion markers on crown */}
        {status !== 'missing' && Object.keys(surfaces).length > 0 && (
          <div
            className={`absolute inset-x-0 flex items-center justify-center gap-0.5 pointer-events-none ${
              isUpper ? 'bottom-1.5' : 'top-1.5'
            }`}
          >
            {(['O', 'M', 'D', 'B', 'L'] as const).map((sk) =>
              surfaces[sk] ? (
                <span
                  key={sk}
                  className="w-1.5 h-1.5 rounded-full border border-white/80"
                  style={{ backgroundColor: TOOTH_CONDITION_META[surfaces[sk]].stroke }}
                />
              ) : null,
            )}
          </div>
        )}
      </div>

      {/* Accessible text marker (not color-only!) */}
      <div className="h-3.5 flex items-center justify-center">
        {shortCode && (
          <span
            className="text-[9px] font-mono font-bold leading-none px-1 py-0.5 rounded"
            style={{
              color: status === 'crown' ? '#7A5B1F' : meta.stroke,
              backgroundColor: status === 'crown' ? '#FBF3DF' : `${meta.fill}55`,
            }}
          >
            {shortCode}
          </span>
        )}
      </div>

      {!isUpper && (
        <span
          className={`text-[10px] font-mono tabular-nums font-semibold leading-none mt-0.5 ${
            selected ? 'text-[#0F2A5C]' : status !== 'healthy' ? 'text-[#174A78]' : 'text-[#5B6877]'
          }`}
        >
          {fdi}
        </span>
      )}
    </button>
  );
}

export function OdontogramView({
  lang,
  patients,
  fixedPatientId,
  clinicSettings = {},
  presets,
  onPrintDoc,
  onNavigate,
  onNotify,
}: OdontogramViewProps) {
  const [patientId, setPatientId] = useState(fixedPatientId || patients[0]?.id || '');
  const [showDeciduous, setShowDeciduous] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | ToothCondition>('all');
  const [multiMode, setMultiMode] = useState(false);
  const [multiSelected, setMultiSelected] = useState<number[]>([]);

  const [teeth, setTeeth] = useState<ToothRecord[]>([]);
  const [conditions, setConditions] = useState<DentalConditionEntry[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [plans, setPlans] = useState<TreatmentPlan[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);

  const [selectedFdi, setSelectedFdi] = useState<number>(11);
  const [selectedSurface, setSelectedSurface] = useState<'whole' | 'O' | 'M' | 'D' | 'B' | 'L'>('O');
  const [selectedCondition, setSelectedCondition] = useState<ToothCondition>('caries');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('');
  const [procedureLabel, setProcedureLabel] = useState('');
  const [procedurePrice, setProcedurePrice] = useState<string>('0');
  const [procedureDuration, setProcedureDuration] = useState<number>(30);
  const [notes, setNotes] = useState('');
  const [targetPlanId, setTargetPlanId] = useState<string>('');
  const [targetInvoiceId, setTargetInvoiceId] = useState<string>('');
  const [invoiceDocType, setInvoiceDocType] = useState<'invoice' | 'estimate'>('invoice');

  const [bottomTab, setBottomTab] = useState<'history' | 'xrays' | 'billing'>('history');
  const [onlySelectedToothHistory, setOnlySelectedToothHistory] = useState(false);

  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfReport, setPdfReport] = useState<OdontogramReportData | null>(null);
  const pdfRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (fixedPatientId) {
      setPatientId(fixedPatientId);
    } else if (!patientId && patients[0]?.id) {
      setPatientId(patients[0].id);
    }
  }, [fixedPatientId, patients]);

  useEffect(() => {
    apiFetch<{ catalog: CatalogItem[] }>('/api/treatments/catalog')
      .then((res) => setCatalog(res.catalog))
      .catch(() => {});
  }, []);

  const loadChart = (id: string) => {
    if (!id) {
      setTeeth([]);
      setConditions([]);
      setTreatments([]);
      setPlans([]);
      setInvoices([]);
      setAttachments([]);
      return;
    }
    apiFetch<{
      teeth: ToothRecord[];
      conditions: DentalConditionEntry[];
      treatments?: Treatment[];
      plans?: TreatmentPlan[];
      invoices?: Invoice[];
      attachments?: Attachment[];
    }>(`/api/patients/${id}/odontogram`)
      .then((res) => {
        setTeeth(res.teeth || []);
        setConditions(res.conditions || []);
        setTreatments(res.treatments || []);
        setPlans(res.plans || []);
        setInvoices(res.invoices || []);
        setAttachments(res.attachments || []);
      })
      .catch((e) => onNotify((e as Error).message, 'error'));
  };

  useEffect(() => {
    loadChart(patientId);
  }, [patientId]);

  const toothMap = useMemo(() => {
    const map = new Map<number, ToothRecord>();
    for (const t of teeth) map.set(t.fdi_number, t);
    return map;
  }, [teeth]);

  const activeTeethList = showDeciduous ? [...UPPER_DECID, ...LOWER_DECID] : [...UPPER_PERM, ...LOWER_PERM];

  const stats = useMemo(() => {
    let caries = 0;
    let fillings = 0;
    let prosthetics = 0;
    let rootCanal = 0;
    let missingExt = 0;
    let perio = 0;
    for (const fdi of activeTeethList) {
      const st = toothMap.get(fdi)?.status || 'healthy';
      if (st === 'caries') caries += 1;
      else if (st === 'filling') fillings += 1;
      else if (st === 'crown' || st === 'bridge' || st === 'implant') prosthetics += 1;
      else if (st === 'root_canal') rootCanal += 1;
      else if (st === 'missing' || st === 'extraction') missingExt += 1;
      else if (st === 'periodontal') perio += 1;
    }
    const healthy = activeTeethList.length - caries - fillings - prosthetics - rootCanal - missingExt - perio;
    const planTotalUsd = plans
      .filter((p) => p.status !== 'cancelled')
      .reduce((sum, p) => sum + Number(p.total_cost || 0), 0);
    const unpaidUsd = invoices
      .filter((inv) => inv.currency === 'USD' && inv.status !== 'cancelled')
      .reduce((sum, inv) => sum + Math.max(0, Number(inv.total || 0) - Number(inv.paid_amount || 0)), 0);
    return { healthy, caries, fillings, prosthetics, rootCanal, missingExt, perio, planTotalUsd, unpaidUsd };
  }, [activeTeethList, toothMap, plans, invoices]);

  const currentTooth = toothMap.get(selectedFdi);
  const currentSurfaces: Record<string, ToothCondition> = useMemo(() => {
    if (!currentTooth?.surfaces_json) return {};
    try {
      return JSON.parse(currentTooth.surfaces_json) as Record<string, ToothCondition>;
    } catch {
      return {};
    }
  }, [currentTooth]);

  const selectedGeo = getToothGeometry(selectedFdi, currentTooth?.status || 'healthy', false);

  const handleToothClick = (fdi: number) => {
    setSelectedFdi(fdi);
    if (multiMode) {
      setMultiSelected((cur) => (cur.includes(fdi) ? cur.filter((x) => x !== fdi) : [...cur, fdi]));
    }
  };

  const handleSelectCatalog = (catId: string) => {
    setSelectedCatalogId(catId);
    const item = catalog.find((c) => c.id === catId);
    if (!item) return;
    setProcedureLabel(lang === 'ar' ? item.name_ar : item.name_en);
    setProcedurePrice(String(item.default_price_usd));
    setProcedureDuration(item.duration_min);
    // Smart condition suggestion based on catalog category
    const catLower = item.category.toLowerCase();
    if (catLower.includes('filling')) setSelectedCondition('filling');
    else if (catLower.includes('root')) setSelectedCondition('root_canal');
    else if (catLower.includes('extract')) setSelectedCondition('extraction');
    else if (catLower.includes('crown')) setSelectedCondition('crown');
    else if (catLower.includes('bridge')) setSelectedCondition('bridge');
    else if (catLower.includes('implant')) setSelectedCondition('implant');
    else if (catLower.includes('perio')) setSelectedCondition('periodontal');
  };

  const targetTeethArray = multiMode && multiSelected.length > 0 ? multiSelected : [selectedFdi];

  const handleSaveCondition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) return;
    setSaving(true);
    try {
      const label = procedureLabel.trim() || TOOTH_CONDITION_META[selectedCondition][lang];
      for (const fdi of targetTeethArray) {
        const dentition = fdi >= 51 ? 'deciduous' : 'permanent';
        await apiFetch(`/api/patients/${patientId}/odontogram/conditions`, {
          method: 'POST',
          body: JSON.stringify({
            fdiNumber: fdi,
            dentition,
            surface: selectedSurface,
            conditionType: selectedCondition,
            procedureLabel: label,
            notes: notes.trim(),
          }),
        });
      }
      setNotes('');
      setMultiSelected([]);
      loadChart(patientId);
      onNotify(
        tr(
          lang,
          `تم تحديث حالة ${targetTeethArray.length > 1 ? `${targetTeethArray.length} أسنان` : `السن ${selectedFdi}`} في المخطط السني.`,
          `Saved condition for ${targetTeethArray.length > 1 ? `${targetTeethArray.length} teeth` : `tooth ${selectedFdi}`}.`,
        ),
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordTreatment = async () => {
    if (!patientId) return;
    const procName = procedureLabel.trim() || TOOTH_CONDITION_META[selectedCondition][lang];
    const priceNum = Math.max(0, Number(procedurePrice || '0') || 0);
    setActionBusy('treatment');
    try {
      const today = new Date().toISOString().slice(0, 10);
      for (const fdi of targetTeethArray) {
        await apiFetch('/api/treatments', {
          method: 'POST',
          body: JSON.stringify({
            patientId,
            catalogId: selectedCatalogId || null,
            procedureName: `${procName} (FDI ${fdi})`,
            category: selectedCondition,
            fdiNumber: fdi,
            price: priceNum,
            currency: 'USD',
            durationMin: procedureDuration,
            status: 'completed',
            treatmentDate: today,
            notes: notes.trim(),
            createInvoice: false,
          }),
        });
      }
      loadChart(patientId);
      onNotify(
        tr(
          lang,
          `تم تسجيل العلاج المنفّذ بنجاح للسن ${targetTeethArray.join(', ')} (${formatMoney(priceNum * targetTeethArray.length, 'USD')}).`,
          `Recorded treatment for tooth ${targetTeethArray.join(', ')}.`,
        ),
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(null);
    }
  };

  const handleAddToPlan = async () => {
    if (!patientId) return;
    const procName = procedureLabel.trim() || TOOTH_CONDITION_META[selectedCondition][lang];
    const priceNum = Math.max(0, Number(procedurePrice || '0') || 0);
    setActionBusy('plan');
    try {
      let activePlanId = targetPlanId || null;
      for (const fdi of targetTeethArray) {
        const res = await apiFetch<{ planId: string }>(`/api/patients/${patientId}/odontogram/add-to-plan`, {
          method: 'POST',
          body: JSON.stringify({
            planId: activePlanId,
            fdiNumber: fdi,
            procedureName: procName,
            cost: priceNum,
            notes: notes.trim(),
          }),
        });
        activePlanId = res.planId;
      }
      if (activePlanId) setTargetPlanId(activePlanId);
      loadChart(patientId);
      onNotify(
        tr(
          lang,
          `تمت إضافة الإجراء للسن ${targetTeethArray.join(', ')} إلى خطة العلاج.`,
          `Added tooth ${targetTeethArray.join(', ')} procedure to treatment plan.`,
        ),
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(null);
    }
  };

  const handleAddToInvoice = async () => {
    if (!patientId) return;
    const procName = procedureLabel.trim() || TOOTH_CONDITION_META[selectedCondition][lang];
    const priceNum = Math.max(0, Number(procedurePrice || '0') || 0);
    setActionBusy('invoice');
    try {
      let invId = targetInvoiceId || null;
      let invNum = '';
      for (const fdi of targetTeethArray) {
        const res = await apiFetch<{ invoiceId: string; invoiceNumber: string }>(
          `/api/patients/${patientId}/odontogram/add-to-invoice`,
          {
            method: 'POST',
            body: JSON.stringify({
              invoiceId: invId,
              docType: invoiceDocType,
              fdiNumber: fdi,
              description: `${procName} — FDI ${fdi}`,
              unitPrice: priceNum,
              notes: notes.trim(),
            }),
          },
        );
        invId = res.invoiceId;
        invNum = res.invoiceNumber;
      }
      if (invId) setTargetInvoiceId(invId);
      loadChart(patientId);
      onNotify(
        tr(
          lang,
          `تمت إضافة البند إلى ${invoiceDocType === 'estimate' ? 'عرض السعر' : 'الفاتورة'} رقم ${invNum}.`,
          `Added line item to ${invoiceDocType} ${invNum}.`,
        ),
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(null);
    }
  };

  const handleDeleteEntry = async (condId: string) => {
    try {
      await apiFetch(`/api/odontogram/conditions/${condId}`, { method: 'DELETE' });
      loadChart(patientId);
      onNotify(tr(lang, 'تم حذف القيد من السجل.', 'Removed chart entry.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const fetchReportData = async (): Promise<OdontogramReportData | null> => {
    if (!patientId) return null;
    const detail = await apiFetch<{
      patient: Patient;
      medicalHistory: MedicalHistory | null;
      teeth: ToothRecord[];
      conditions: DentalConditionEntry[];
      treatments: Treatment[];
      plans: TreatmentPlan[];
    }>(`/api/patients/${patientId}`);
    return {
      patient: detail.patient,
      medicalHistory: detail.medicalHistory,
      teeth: detail.teeth,
      conditions: detail.conditions,
      treatments: detail.treatments,
      plans: detail.plans,
      includeDeciduous: showDeciduous,
      generatedAt: new Date().toISOString(),
    };
  };

  const handleDownloadPdf = async () => {
    if (!patientId) return;
    setPdfBusy(true);
    try {
      const report = await fetchReportData();
      if (!report) return;
      setPdfReport(report);
      await new Promise((r) => setTimeout(r, 180));
      if (!pdfRef.current) throw new Error('PDF renderer not ready');
      const fileName = `DR_MAYSAM_Odontogram_${report.patient.patient_code}_${new Date().toISOString().slice(0, 10)}.pdf`;
      await exportElementToPdf(pdfRef.current, fileName);
      onNotify(tr(lang, `تم تصدير تقرير المخطط السني PDF بنجاح (${fileName}).`, `Exported odontogram PDF (${fileName}).`));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  const handlePrintPreview = async () => {
    if (!patientId || !onPrintDoc) return;
    setPdfBusy(true);
    try {
      const report = await fetchReportData();
      if (!report) return;
      onPrintDoc({ kind: 'odontogram', report });
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  const visibleConditions = onlySelectedToothHistory
    ? conditions.filter((c) => c.fdi_number === selectedFdi)
    : conditions;

  const toothAttachments = attachments.filter(
    (a) => a.fdi_number === selectedFdi || a.category === 'panoramic',
  );

  // Clean Empty State when the real clinic has 0 patients
  if (!fixedPatientId && patients.length === 0) {
    return (
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-12 text-center max-w-2xl mx-auto">
        <div className="w-20 h-24 mx-auto mb-4 flex items-center justify-center">
          <img
            src={TOOTH_ATLAS_IMAGES.molar}
            alt={tr(lang, 'نموذج سن تشريحي', 'Anatomical molar specimen')}
            className="w-full h-full object-contain opacity-90"
            style={{ mixBlendMode: 'multiply' }}
          />
        </div>
        <h2 className="text-lg font-bold text-[#0F2A5C]">
          {tr(lang, 'المخطط السني التشريحي جاهز للاستخدام', 'Anatomical Odontogram is Ready')}
        </h2>
        <p className="text-sm text-[#5B6877] mt-2 max-w-md mx-auto">
          {tr(
            lang,
            'لا يوجد مرضى مسجلون بعد في قاعدة البيانات النظيفة. أضف أول مريض لتبدأ تخطيط الأسنان وربط العلاجات والفواتير والأشعة.',
            'No patients are registered in this clean database yet. Add your first patient to start charting teeth and linking treatments and invoices.',
          )}
        </p>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('patients')}
            className="mt-5 inline-flex items-center gap-2 h-10 px-5 rounded-md bg-[#174A78] hover:bg-[#123A5E] text-white text-sm font-medium cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{tr(lang, 'إضافة أول مريض', 'Add First Patient')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Clinical Toolbar */}
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {!fixedPatientId && (
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-[#5B6877]">{tr(lang, 'المريض:', 'Patient:')}</label>
              <select
                value={patientId}
                onChange={(e) => {
                  setPatientId(e.target.value);
                  setTargetPlanId('');
                  setTargetInvoiceId('');
                  setMultiSelected([]);
                }}
                className="h-9 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm text-[#29323D] focus:outline-none focus:border-[#174A78]"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.patient_code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md">
            <button
              type="button"
              onClick={() => setShowDeciduous(false)}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer transition-colors whitespace-nowrap ${
                !showDeciduous ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
              }`}
            >
              {tr(lang, 'أسنان دائمة (32)', 'Permanent (32)')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDeciduous(true);
                setSelectedFdi(51);
              }}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer transition-colors whitespace-nowrap ${
                showDeciduous ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
              }`}
            >
              {tr(lang, 'أسنان لبنية (20)', 'Deciduous (20)')}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMultiMode((v) => !v);
              setMultiSelected([]);
            }}
            className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-md border cursor-pointer whitespace-nowrap transition-colors ${
              multiMode
                ? 'bg-[#EAF1F8] border-[#174A78] text-[#174A78]'
                : 'bg-white border-[#E1E6EC] text-[#5B6877] hover:bg-[#F3F5F7]'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>
              {multiMode
                ? tr(lang, `تحديد متعدد (${multiSelected.length})`, `Multi-select (${multiSelected.length})`)
                : tr(lang, 'تحديد متعدد', 'Multi-select')}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfBusy || !patientId}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{pdfBusy ? tr(lang, 'جاري التصدير...', 'Exporting...') : tr(lang, 'تصدير PDF مباشر', 'Export PDF')}</span>
          </button>
          {onPrintDoc && (
            <button
              type="button"
              onClick={handlePrintPreview}
              disabled={pdfBusy || !patientId}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium border border-[#E1E6EC] bg-white hover:bg-[#F3F5F7] text-[#0F2A5C] rounded-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{tr(lang, 'معاينة وطباعة', 'Print Preview')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Real Clinical & Financial KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {[
          { label: tr(lang, 'سليم', 'Healthy'), val: stats.healthy, color: '#2E9D72' },
          { label: tr(lang, 'تسوس', 'Caries'), val: stats.caries, color: '#D9534F' },
          { label: tr(lang, 'حشوات', 'Fillings'), val: stats.fillings, color: '#174A78' },
          { label: tr(lang, 'تيجان/جسور/زراعة', 'Prosthetics'), val: stats.prosthetics, color: '#9D7B3B' },
          { label: tr(lang, 'علاج عصب', 'Root Canal'), val: stats.rootCanal, color: '#C97B1A' },
          { label: tr(lang, 'مفقود/خلع', 'Missing/Ext'), val: stats.missingExt, color: '#6B7888' },
          {
            label: tr(lang, 'قيمة الخطط', 'Plans Total'),
            val: formatMoney(stats.planTotalUsd, 'USD'),
            sub: stats.unpaidUsd > 0 ? tr(lang, `متبقي ${formatMoney(stats.unpaidUsd, 'USD')}`, `Due ${formatMoney(stats.unpaidUsd, 'USD')}`) : undefined,
            color: '#0F2A5C',
          },
        ].map((k, idx) => (
          <div key={idx} className="bg-white rounded-lg border border-[#E1E6EC] px-3.5 py-2.5">
            <div className="text-[11px] text-[#5B6877] truncate">{k.label}</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-0.5" style={{ color: k.color }}>
              {k.val}
            </div>
            {k.sub && <div className="text-[10px] font-mono tabular-nums text-[#D9534F]">{k.sub}</div>}
          </div>
        ))}
      </div>

      {/* Main Anatomical Atlas + Actionable Clinical Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 bg-white rounded-lg border border-[#E1E6EC] p-5 overflow-x-auto">
          {/* Interactive Status Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-[#E1E6EC]">
            <div className="text-xs font-semibold text-[#0F2A5C]">
              {tr(lang, 'الأطلس التشريحي الطبي للأسنان (FDI)', 'Medical Anatomical Dental Atlas (FDI)')}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-2 py-1 text-[11px] rounded cursor-pointer transition-colors ${
                  statusFilter === 'all' ? 'bg-[#174A78] text-white' : 'bg-[#F3F5F7] text-[#5B6877] hover:text-[#29323D]'
                }`}
              >
                {tr(lang, 'الكل', 'All')}
              </button>
              {(['caries', 'filling', 'crown', 'implant', 'root_canal', 'missing'] as ToothCondition[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setStatusFilter(c)}
                  className={`px-2 py-1 text-[11px] rounded cursor-pointer transition-colors ${
                    statusFilter === c ? 'bg-[#174A78] text-white' : 'bg-[#F3F5F7] text-[#5B6877] hover:text-[#29323D]'
                  }`}
                >
                  {TOOTH_CONDITION_META[c][lang]}
                </button>
              ))}
            </div>
          </div>

          <div className="min-w-[700px] flex flex-col items-center gap-5" dir="ltr">
            {/* Upper Arch */}
            <div className="w-full">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#5B6877] px-2 mb-2">
                <span>{tr(lang, 'اليمين العلوي (Q1)', 'Upper Right (Q1)')}</span>
                <span className="font-semibold text-[#0F2A5C]">{tr(lang, 'الفك العلوي — Maxillary Arch', 'Maxillary Arch (Upper)')}</span>
                <span>{tr(lang, 'اليسار العلوي (Q2)', 'Upper Left (Q2)')}</span>
              </div>
              <div className="flex items-end justify-center gap-0.5 pb-4 border-b border-dashed border-[#CBD4DF] bg-white">
                {(showDeciduous ? UPPER_DECID : UPPER_PERM).map((fdi) => {
                  const rec = toothMap.get(fdi);
                  const st = rec?.status || 'healthy';
                  const dimmed = statusFilter !== 'all' && st !== statusFilter;
                  const isSelected = multiMode ? multiSelected.includes(fdi) : selectedFdi === fdi;
                  return (
                    <RealisticToothUnit
                      key={fdi}
                      fdi={fdi}
                      isUpper
                      record={rec}
                      selected={isSelected}
                      dimmed={dimmed}
                      onClick={() => handleToothClick(fdi)}
                    />
                  );
                })}
              </div>
            </div>

            {/* Lower Arch */}
            <div className="w-full">
              <div className="flex items-start justify-center gap-0.5 pt-2 bg-white">
                {(showDeciduous ? LOWER_DECID : LOWER_PERM).map((fdi) => {
                  const rec = toothMap.get(fdi);
                  const st = rec?.status || 'healthy';
                  const dimmed = statusFilter !== 'all' && st !== statusFilter;
                  const isSelected = multiMode ? multiSelected.includes(fdi) : selectedFdi === fdi;
                  return (
                    <RealisticToothUnit
                      key={fdi}
                      fdi={fdi}
                      isUpper={false}
                      record={rec}
                      selected={isSelected}
                      dimmed={dimmed}
                      onClick={() => handleToothClick(fdi)}
                    />
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium text-[#5B6877] px-2 mt-2">
                <span>{tr(lang, 'اليمين السفلي (Q4)', 'Lower Right (Q4)')}</span>
                <span className="font-semibold text-[#0F2A5C]">{tr(lang, 'الفك السفلي — Mandibular Arch', 'Mandibular Arch (Lower)')}</span>
                <span>{tr(lang, 'اليسار السفلي (Q3)', 'Lower Left (Q3)')}</span>
              </div>
            </div>
          </div>

          {/* Condition Legend (Clean unboxed metadata with color + text code) */}
          <div className="mt-5 pt-4 border-t border-[#E1E6EC] flex flex-wrap gap-x-4 gap-y-2 text-[11px]">
            {CONDITIONS.map((c) => (
              <div key={c} className="inline-flex items-center gap-1.5 text-[#5B6877]">
                <span
                  className="w-2.5 h-2.5 rounded-sm border"
                  style={{ backgroundColor: TOOTH_CONDITION_META[c].fill, borderColor: TOOTH_CONDITION_META[c].stroke }}
                />
                <span>{TOOTH_CONDITION_META[c][lang]}</span>
                {TOOTH_SHORT_CODES[c] && (
                  <span className="font-mono text-[10px] font-bold text-[#29323D]">({TOOTH_SHORT_CODES[c]})</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Actionable Tooth Clinical & Billing Inspector */}
        <div className="xl:col-span-4 bg-white rounded-lg border border-[#E1E6EC] p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E1E6EC]">
            <div className="min-w-0">
              <div className="text-[11px] text-[#5B6877]">
                {multiMode && multiSelected.length > 0
                  ? tr(lang, `الأسنان المحددة (${multiSelected.length})`, `Selected Teeth (${multiSelected.length})`)
                  : getToothLabel(selectedFdi, lang)}
              </div>
              <div className="text-xl font-bold text-[#0F2A5C] font-mono tabular-nums mt-0.5">
                {multiMode && multiSelected.length > 0
                  ? `FDI ${multiSelected.join(', ')}`
                  : `FDI ${selectedFdi}`}
              </div>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded bg-[#F3F5F7] text-[#29323D] whitespace-nowrap shrink-0">
              {TOOTH_CONDITION_META[currentTooth?.status || 'healthy'][lang]}
            </span>
          </div>

          {/* Realistic Macro Specimen + Photorealistic Occlusal Surface Picker */}
          <div className="grid grid-cols-2 gap-3 items-center pb-3 border-b border-[#F0F2F5]">
            <div className="flex flex-col items-center">
              <div className="w-24 h-28 flex items-center justify-center bg-white">
                <img
                  src={selectedGeo.src}
                  alt={getToothLabel(selectedFdi, lang)}
                  className="w-full h-full object-contain"
                  style={{
                    mixBlendMode: 'multiply',
                    transform: `scale(${selectedGeo.flipX ? -1 : 1}, ${selectedGeo.flipY ? -1 : 1})`,
                  }}
                />
              </div>
              <span className="text-[10px] text-[#8A97A8] mt-1">{tr(lang, 'تشريح السن', 'Anatomy')}</span>
            </div>

            <div className="flex flex-col items-center">
              <div className="relative w-[112px] h-[112px]">
                <img
                  src={TOOTH_ATLAS_IMAGES.occlusal}
                  alt={tr(lang, 'السطح الإطباقي للسن', 'Occlusal crown view')}
                  className="absolute inset-0 w-full h-full object-contain"
                  style={{ mixBlendMode: 'multiply' }}
                />
                <svg viewBox="0 0 120 120" className="relative w-full h-full select-none">
                  {(
                    [
                      { s: 'B', pts: '10,10 110,10 85,35 35,35' },
                      { s: 'L', pts: '35,85 85,85 110,110 10,110' },
                      { s: 'M', pts: '10,10 35,35 35,85 10,110' },
                      { s: 'D', pts: '85,35 110,10 110,110 85,85' },
                    ] as const
                  ).map(({ s, pts }) => {
                    const cond = currentSurfaces[s];
                    return (
                      <polygon
                        key={s}
                        points={pts}
                        fill={cond ? `${TOOTH_CONDITION_META[cond].fill}B8` : 'rgba(255,255,255,0.08)'}
                        stroke={selectedSurface === s ? '#174A78' : 'rgba(23,74,120,0.35)'}
                        strokeWidth={selectedSurface === s ? 3 : 1}
                        className="cursor-pointer transition-colors"
                        onClick={() => setSelectedSurface(s)}
                      />
                    );
                  })}
                  <rect
                    x="35"
                    y="35"
                    width="50"
                    height="50"
                    fill={currentSurfaces.O ? `${TOOTH_CONDITION_META[currentSurfaces.O].fill}C0` : 'rgba(255,255,255,0.12)'}
                    stroke={selectedSurface === 'O' ? '#174A78' : 'rgba(23,74,120,0.35)'}
                    strokeWidth={selectedSurface === 'O' ? 3 : 1}
                    className="cursor-pointer transition-colors"
                    onClick={() => setSelectedSurface('O')}
                  />
                  <text x="60" y="25" textAnchor="middle" fontSize="11" fill="#0F2A5C" fontWeight="700" pointerEvents="none">B</text>
                  <text x="60" y="102" textAnchor="middle" fontSize="11" fill="#0F2A5C" fontWeight="700" pointerEvents="none">L</text>
                  <text x="21" y="64" textAnchor="middle" fontSize="11" fill="#0F2A5C" fontWeight="700" pointerEvents="none">M</text>
                  <text x="99" y="64" textAnchor="middle" fontSize="11" fill="#0F2A5C" fontWeight="700" pointerEvents="none">D</text>
                  <text x="60" y="64" textAnchor="middle" fontSize="12" fill="#0F2A5C" fontWeight="800" pointerEvents="none">O</text>
                </svg>
              </div>
              <span className="text-[10px] text-[#8A97A8] mt-1">{tr(lang, 'اختر السطح', 'Select Surface')}</span>
            </div>
          </div>

          <form onSubmit={handleSaveCondition} className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                  {tr(lang, 'السطح', 'Surface')}
                </label>
                <select
                  value={selectedSurface}
                  onChange={(e) => setSelectedSurface(e.target.value as typeof selectedSurface)}
                  className="w-full h-9 px-2.5 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs"
                >
                  {SURFACES.map((sf) => (
                    <option key={sf.key} value={sf.key}>
                      {sf[lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                  {tr(lang, 'الحالة السنية', 'Condition')}
                </label>
                <select
                  value={selectedCondition}
                  onChange={(e) => setSelectedCondition(e.target.value as ToothCondition)}
                  className="w-full h-9 px-2.5 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {TOOTH_CONDITION_META[c][lang]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Catalog Procedure Link (Real Editable Prices!) */}
            <div>
              <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                {tr(lang, 'الربط بدليل الخدمات والأسعار', 'Link Clinic Service & Price')}
              </label>
              <select
                value={selectedCatalogId}
                onChange={(e) => handleSelectCatalog(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs"
              >
                <option value="">{tr(lang, '— اختر خدمة لتعبئة السعر تلقائياً —', '— Choose service to auto-fill price —')}</option>
                {catalog.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {lang === 'ar' ? cat.name_ar : cat.name_en} (${cat.default_price_usd})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                  {tr(lang, 'الإجراء / الوصف', 'Procedure')}
                </label>
                <input
                  type="text"
                  value={procedureLabel}
                  onChange={(e) => setProcedureLabel(e.target.value)}
                  placeholder={tr(lang, 'مثال: حشوة كومبوزيت ضوئية', 'e.g. Composite filling')}
                  className="w-full h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                  {tr(lang, 'السعر ($)', 'Price ($)')}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={procedurePrice}
                  onChange={(e) => setProcedurePrice(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs font-mono tabular-nums"
                />
              </div>
            </div>
            <PresetChips
              options={presets?.procedure_labels}
              currentValue={procedureLabel}
              onSelect={setProcedureLabel}
              mode="replace"
              lang={lang}
            />

            <div>
              <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                {tr(lang, 'ملاحظات سريرية', 'Clinical Notes')}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full p-2 rounded-md border border-[#E1E6EC] text-xs"
              />
              <PresetChips
                options={presets?.clinical_notes}
                currentValue={notes}
                onSelect={setNotes}
                mode="append"
                lang={lang}
              />
            </div>

            <button
              type="submit"
              disabled={saving || !patientId}
              className="w-full h-9 inline-flex items-center justify-center gap-2 bg-[#174A78] hover:bg-[#123A5E] text-white text-xs font-medium rounded-md cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? tr(lang, 'جاري الحفظ...', 'Saving...') : tr(lang, 'حفظ حالة السن في المخطط', 'Save Tooth Condition')}</span>
            </button>
          </form>

          {/* Direct Clinical & Billing Workflow Bridges */}
          <div className="pt-3 border-t border-[#E1E6EC] space-y-2.5">
            <div className="text-[11px] font-semibold text-[#0F2A5C]">
              {tr(lang, 'إجراءات سريرية ومالية مباشرة للسن', 'Direct Clinical & Billing Actions')}
            </div>

            <button
              type="button"
              disabled={Boolean(actionBusy) || !patientId}
              onClick={handleRecordTreatment}
              className="w-full h-9 inline-flex items-center justify-center gap-2 border border-[#174A78]/30 bg-[#EAF1F8] hover:bg-[#DCE8F4] text-[#0F2A5C] text-xs font-medium rounded-md cursor-pointer disabled:opacity-60"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              <span>
                {actionBusy === 'treatment'
                  ? tr(lang, 'جاري التسجيل...', 'Recording...')
                  : tr(lang, 'تسجيل كعلاج منفّذ', 'Log Performed Treatment')}
              </span>
            </button>

            <div className="grid grid-cols-1 gap-1.5">
              {plans.length > 0 && (
                <select
                  value={targetPlanId}
                  onChange={(e) => setTargetPlanId(e.target.value)}
                  className="w-full h-8 px-2 rounded border border-[#E1E6EC] bg-[#FAFBFD] text-[11px]"
                >
                  <option value="">{tr(lang, 'إنشاء خطة علاج جديدة', 'Create new treatment plan')}</option>
                  {plans.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.title} ({formatMoney(pl.total_cost, pl.currency)})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={Boolean(actionBusy) || !patientId}
                onClick={handleAddToPlan}
                className="w-full h-9 inline-flex items-center justify-center gap-2 border border-[#E1E6EC] bg-white hover:bg-[#F3F5F7] text-[#29323D] text-xs font-medium rounded-md cursor-pointer disabled:opacity-60"
              >
                <ClipboardPlus className="w-3.5 h-3.5 text-[#174A78]" />
                <span>
                  {actionBusy === 'plan'
                    ? tr(lang, 'جاري الإضافة...', 'Adding...')
                    : tr(lang, 'إضافة إلى خطة العلاج', 'Add to Treatment Plan')}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={invoiceDocType}
                  onChange={(e) => setInvoiceDocType(e.target.value as 'invoice' | 'estimate')}
                  className="h-8 px-2 rounded border border-[#E1E6EC] bg-[#FAFBFD] text-[11px]"
                >
                  <option value="invoice">{tr(lang, 'فاتورة', 'Invoice')}</option>
                  <option value="estimate">{tr(lang, 'عرض سعر', 'Estimate')}</option>
                </select>
                <select
                  value={targetInvoiceId}
                  onChange={(e) => setTargetInvoiceId(e.target.value)}
                  className="h-8 px-2 rounded border border-[#E1E6EC] bg-[#FAFBFD] text-[11px]"
                >
                  <option value="">{tr(lang, 'مستند جديد', 'New Document')}</option>
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} ({formatMoney(inv.total, inv.currency)})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={Boolean(actionBusy) || !patientId}
                onClick={handleAddToInvoice}
                className="w-full h-9 inline-flex items-center justify-center gap-2 border border-[#C7A76C]/50 bg-[#FBF6EB] hover:bg-[#F5EBD4] text-[#6B501B] text-xs font-medium rounded-md cursor-pointer disabled:opacity-60"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>
                  {actionBusy === 'invoice'
                    ? tr(lang, 'جاري الفوترة...', 'Adding...')
                    : tr(lang, 'إضافة إلى الفاتورة / عرض السعر', 'Add to Invoice / Quote')}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Connected Tabs: Chart History / Linked Tooth X-Rays / Plans & Invoices */}
      <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-hidden">
        <div className="px-5 py-2.5 border-b border-[#E1E6EC] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md">
            <button
              type="button"
              onClick={() => setBottomTab('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                bottomTab === 'history' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{tr(lang, `السجل السني (${conditions.length})`, `History (${conditions.length})`)}</span>
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('xrays')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                bottomTab === 'xrays' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
              }`}
            >
              <FileImage className="w-3.5 h-3.5" />
              <span>{tr(lang, `الأشعة المرتبطة (${toothAttachments.length})`, `Linked X-Rays (${toothAttachments.length})`)}</span>
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('billing')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                bottomTab === 'billing' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>{tr(lang, `العلاجات والفواتير (${treatments.length + invoices.length})`, `Treatments & Invoices (${treatments.length + invoices.length})`)}</span>
            </button>
          </div>

          {bottomTab === 'history' && (
            <label className="inline-flex items-center gap-2 text-xs text-[#5B6877] cursor-pointer">
              <input
                type="checkbox"
                checked={onlySelectedToothHistory}
                onChange={(e) => setOnlySelectedToothHistory(e.target.checked)}
                className="rounded border-[#C8D1DC] text-[#174A78]"
              />
              <span>{tr(lang, `السن المحدد فقط (FDI ${selectedFdi})`, `Selected tooth only (FDI ${selectedFdi})`)}</span>
            </label>
          )}
        </div>

        {bottomTab === 'history' && (
          visibleConditions.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#5B6877]">
              {tr(lang, 'لا توجد قيود مسجلة بعد لهذا المريض أو السن.', 'No dental chart entries recorded yet.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'السن', 'FDI')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'السطح', 'Surface')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الحالة / الإجراء', 'Condition / Procedure')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الطبيب', 'Doctor')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                    <th className="py-2.5 px-4 text-center">{tr(lang, 'إجراء', 'Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleConditions.map((c) => {
                    const meta = TOOTH_CONDITION_META[c.condition_type];
                    return (
                      <tr key={c.id} className="border-b border-[#F0F2F5] last:border-b-0 hover:bg-[#FAFBFD]">
                        <td className="py-2.5 px-4 font-mono font-semibold text-[#174A78]">
                          <button
                            type="button"
                            onClick={() => setSelectedFdi(c.fdi_number)}
                            className="hover:underline cursor-pointer"
                          >
                            {c.fdi_number}
                          </button>
                        </td>
                        <td className="py-2.5 px-4 font-mono">{c.surface}</td>
                        <td className="py-2.5 px-4">
                          <span className="font-medium text-[#29323D]">{meta ? meta[lang] : c.condition_type}</span>
                          {c.procedure_label && <span className="text-[#5B6877]"> · {c.procedure_label}</span>}
                          {c.notes && <div className="text-[11px] text-[#8A97A8]">{c.notes}</div>}
                        </td>
                        <td className="py-2.5 px-4 text-[#5B6877]">{c.doctor_name}</td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-[#5B6877]">{formatShortDate(c.recorded_at, lang)}</td>
                        <td className="py-2.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(c.id)}
                            className="p-1 text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                            title={tr(lang, 'حذف', 'Delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {bottomTab === 'xrays' && (
          toothAttachments.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#5B6877]">
              {tr(
                lang,
                `لا توجد صور أشعة مرتبطة بالسن FDI ${selectedFdi} أو أشعة بانورامية لهذا المريض بعد.`,
                `No X-rays linked to FDI ${selectedFdi} or panoramic images yet.`,
              )}
            </div>
          ) : (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {toothAttachments.map((att) => (
                <div key={att.id} className="border border-[#E1E6EC] rounded-lg overflow-hidden bg-[#FAFBFD]">
                  {att.mime_type.startsWith('image/') && (
                    <img
                      src={att.url}
                      alt={att.title}
                      className="w-full h-36 object-cover bg-[#0F2A5C]"
                    />
                  )}
                  <div className="p-3 text-xs">
                    <div className="font-semibold text-[#0F2A5C] truncate">{att.title}</div>
                    <div className="text-[11px] text-[#5B6877] mt-0.5">
                      {att.fdi_number ? `FDI ${att.fdi_number}` : tr(lang, 'بانورامية عامة', 'Panoramic')} · {formatShortDate(att.taken_date, lang)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {bottomTab === 'billing' && (
          <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold text-[#0F2A5C] mb-2">
                {tr(lang, 'العلاجات المسجلة لهذا المريض', 'Recorded Treatments')}
              </div>
              {treatments.length === 0 ? (
                <div className="text-xs text-[#8A97A8] py-3">
                  {tr(lang, 'لا توجد علاجات مسجلة بعد.', 'No treatments recorded yet.')}
                </div>
              ) : (
                <div className="divide-y divide-[#F0F2F5] border border-[#E1E6EC] rounded-md">
                  {treatments.slice(0, 8).map((t) => (
                    <div key={t.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-[#29323D] truncate">{t.procedure_name}</div>
                        <div className="text-[10px] text-[#8A97A8]">
                          {t.fdi_number ? `FDI ${t.fdi_number} · ` : ''}{formatShortDate(t.treatment_date, lang)}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-[#174A78] shrink-0 ms-2">
                        {formatMoney(t.price, t.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="text-xs font-semibold text-[#0F2A5C] mb-2">
                {tr(lang, 'الفواتير وعروض الأسعار المرتبطة', 'Linked Invoices & Quotes')}
              </div>
              {invoices.length === 0 ? (
                <div className="text-xs text-[#8A97A8] py-3">
                  {tr(lang, 'لا توجد فواتير أو عروض أسعار بعد.', 'No invoices or estimates yet.')}
                </div>
              ) : (
                <div className="divide-y divide-[#F0F2F5] border border-[#E1E6EC] rounded-md">
                  {invoices.slice(0, 8).map((inv) => (
                    <div key={inv.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-medium text-[#29323D] font-mono">
                          {inv.invoice_number} · {inv.doc_type === 'estimate' ? tr(lang, 'عرض سعر', 'Quote') : tr(lang, 'فاتورة', 'Invoice')}
                        </div>
                        <div className="text-[10px] text-[#8A97A8]">{formatShortDate(inv.issue_date, lang)}</div>
                      </div>
                      <div className="text-end font-mono tabular-nums">
                        <div className="font-semibold text-[#0F2A5C]">{formatMoney(inv.total, inv.currency)}</div>
                        <div className="text-[10px] text-[#5B6877]">
                          {tr(lang, `مدفوع: ${formatMoney(inv.paid_amount, inv.currency)}`, `Paid: ${formatMoney(inv.paid_amount, inv.currency)}`)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Offscreen A4 report rendered for crisp Arabic RTL PDF capture */}
      {pdfReport && (
        <div
          style={{
            position: 'fixed',
            left: '-10000px',
            top: 0,
            pointerEvents: 'none',
            opacity: 1,
            zIndex: -1,
          }}
        >
          <div ref={pdfRef}>
            <OdontogramPdfReport
              lang={lang}
              report={pdfReport}
              clinicSettings={clinicSettings}
              includeLetterhead
            />
          </div>
        </div>
      )}
    </div>
  );
}
