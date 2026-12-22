import { useState } from 'react';
import {
  FileSignature,
  FlaskConical,
  Layers,
  Pill,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_RX_BUNDLES, type RxBundle } from '../data/consentTemplates';
import {
  DENTAL_DRUG_CATALOG,
  DENTAL_LAB_CATALOG,
  DRUG_CATEGORIES,
  LAB_CATEGORIES,
  type DrugCategoryKey,
  type FormularyDrug,
  type FormularyLabTest,
  type LabCategoryKey,
} from '../data/dentalFormulary';
import { apiFetch } from '../lib/api';
import { tr } from '../lib/i18n';
import type { Lang } from '../types';

interface RxCatalogSettingsTabProps {
  lang: Lang;
  isAdmin: boolean;
  clinicSettings: Record<string, string>;
  onSettingsUpdated: (s: Record<string, string>) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function parseArray<T>(raw: string | undefined, fallback: T[]): T[] {
  try {
    if (!raw) return fallback;
    const p = JSON.parse(raw);
    return Array.isArray(p) && p.length > 0 ? p : fallback;
  } catch {
    return fallback;
  }
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      reject(new Error('Only PNG, JPEG, or WebP images are supported.'));
      return;
    }
    if (file.size > 1.8 * 1024 * 1024) {
      reject(new Error('Image must be 1.8 MB or smaller.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function RxCatalogSettingsTab({
  lang,
  isAdmin,
  clinicSettings,
  onSettingsUpdated,
  onNotify,
}: RxCatalogSettingsTabProps) {
  const [section, setSection] = useState<'branding' | 'drugs' | 'labs' | 'bundles'>('branding');
  const [saving, setSaving] = useState(false);

  const [signatureUrl, setSignatureUrl] = useState(clinicSettings.doctor_signature_url || '');
  const [stampUrl, setStampUrl] = useState(clinicSettings.clinic_stamp_url || '');
  const [drugs, setDrugs] = useState<FormularyDrug[]>(() =>
    parseArray<FormularyDrug>(clinicSettings.drug_catalog, DENTAL_DRUG_CATALOG),
  );
  const [labs, setLabs] = useState<FormularyLabTest[]>(() =>
    parseArray<FormularyLabTest>(clinicSettings.lab_catalog, DENTAL_LAB_CATALOG),
  );
  const [bundles, setBundles] = useState<RxBundle[]>(() =>
    parseArray<RxBundle>(clinicSettings.rx_bundles, DEFAULT_RX_BUNDLES),
  );

  // Quick-add drug state
  const [newDrug, setNewDrug] = useState<Omit<FormularyDrug, 'id'>>({
    name: '',
    category: 'antibiotics',
    defaultDose: '1 tablet every 8 hours',
    defaultDuration: '7 days',
    defaultNotesAr: '',
    defaultNotesEn: '',
  });

  // Quick-add lab state
  const [newLab, setNewLab] = useState({
    name: '',
    category: 'biochemistry' as Exclude<LabCategoryKey, 'all'>,
    defaultNotesAr: '',
    defaultNotesEn: '',
  });

  // Quick-add bundle state
  const [newBundle, setNewBundle] = useState({
    nameAr: '',
    nameEn: '',
    rxType: 'medication' as 'medication' | 'lab' | 'both',
    diagnosisAr: '',
    diagnosisEn: '',
    instructionsAr: '',
    instructionsEn: '',
  });

  const savePatch = async (patch: Record<string, string>, successMsg: string) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: Record<string, string> }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      onSettingsUpdated(res.settings);
      onNotify(successMsg);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadImage = async (kind: 'signature' | 'stamp', file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      if (kind === 'signature') {
        setSignatureUrl(dataUrl);
        await savePatch(
          { doctor_signature_url: dataUrl },
          tr(lang, 'تم حفظ صورة توقيع الطبيبة.', 'Doctor signature uploaded.'),
        );
      } else {
        setStampUrl(dataUrl);
        await savePatch(
          { clinic_stamp_url: dataUrl },
          tr(lang, 'تم حفظ صورة ختم العيادة.', 'Clinic stamp uploaded.'),
        );
      }
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const addDrug = () => {
    if (!newDrug.name.trim()) return;
    const next = [...drugs, { ...newDrug, id: `custom_${Date.now().toString(36)}`, name: newDrug.name.trim() }];
    setDrugs(next);
    setNewDrug({
      name: '',
      category: newDrug.category,
      defaultDose: '1 tablet every 8 hours',
      defaultDuration: '7 days',
      defaultNotesAr: '',
      defaultNotesEn: '',
    });
  };

  const addLab = () => {
    if (!newLab.name.trim()) return;
    const catMeta = LAB_CATEGORIES.find((c) => c.key === newLab.category);
    const next: FormularyLabTest[] = [
      ...labs,
      {
        id: `lab_${Date.now().toString(36)}`,
        name: newLab.name.trim(),
        category: newLab.category,
        categoryLabelAr: catMeta?.ar || 'عام',
        categoryLabelEn: catMeta?.en || 'General',
        defaultNotesAr: newLab.defaultNotesAr,
        defaultNotesEn: newLab.defaultNotesEn,
      },
    ];
    setLabs(next);
    setNewLab({ name: '', category: newLab.category, defaultNotesAr: '', defaultNotesEn: '' });
  };

  const addBundle = () => {
    if (!newBundle.nameAr.trim() && !newBundle.nameEn.trim()) return;
    const next: RxBundle[] = [
      ...bundles,
      {
        id: `bnd_${Date.now().toString(36)}`,
        nameAr: newBundle.nameAr.trim() || newBundle.nameEn.trim(),
        nameEn: newBundle.nameEn.trim() || newBundle.nameAr.trim(),
        rxType: newBundle.rxType,
        diagnosisAr: newBundle.diagnosisAr.trim(),
        diagnosisEn: newBundle.diagnosisEn.trim(),
        medications: [],
        labTests: [],
        instructionsAr: newBundle.instructionsAr.trim(),
        instructionsEn: newBundle.instructionsEn.trim(),
      },
    ];
    setBundles(next);
    setNewBundle({
      nameAr: '',
      nameEn: '',
      rxType: 'medication',
      diagnosisAr: '',
      diagnosisEn: '',
      instructionsAr: '',
      instructionsEn: '',
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-2 flex flex-wrap gap-1.5">
        {(
          [
            { k: 'branding', icon: FileSignature, ar: 'التوقيع وختم العيادة', en: 'Signature & Stamp' },
            { k: 'drugs', icon: Pill, ar: `الأدوية (${drugs.length})`, en: `Drug Catalog (${drugs.length})` },
            { k: 'labs', icon: FlaskConical, ar: `التحاليل (${labs.length})`, en: `Lab Catalog (${labs.length})` },
            { k: 'bundles', icon: Layers, ar: `حزم الوصفات (${bundles.length})`, en: `Rx Bundles (${bundles.length})` },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.k}
              type="button"
              onClick={() => setSection(t.k)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                section === t.k ? 'bg-[#0F2A5C] text-white' : 'text-[#5B6877] hover:bg-[#F3F5F7]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tr(lang, t.ar, t.en)}</span>
            </button>
          );
        })}
      </div>

      {/* SIGNATURE & STAMP */}
      {section === 'branding' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F2A5C]">
                {tr(lang, 'توقيع الدكتورة Dr. Maysam Alhaj Hamdo', 'Doctor Signature Image')}
              </h3>
              <p className="text-xs text-[#5B6877] mt-1">
                {tr(
                  lang,
                  'يظهر تلقائياً على جميع الوصفات الطبية ونماذج الموافقة (يفضّل صورة PNG بخلفية شفافة).',
                  'Automatically appears on every prescription and consent form (transparent PNG recommended).',
                )}
              </p>
            </div>
            <div className="h-28 rounded-md border border-dashed border-[#CBD4DF] bg-[#FAFBFD] flex items-center justify-center p-3">
              {signatureUrl ? (
                <img src={signatureUrl} alt="Signature" className="max-h-20 max-w-full object-contain" />
              ) : (
                <span className="text-xs text-[#8A97A8]">{tr(lang, 'لا يوجد توقيع مرفوع بعد', 'No signature uploaded')}</span>
              )}
            </div>
            {isAdmin && (
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-[#174A78] hover:bg-[#123A5E] text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'رفع صورة التوقيع', 'Upload Signature')}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      handleUploadImage('signature', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {signatureUrl && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      setSignatureUrl('');
                      await savePatch({ doctor_signature_url: '' }, tr(lang, 'تم إزالة التوقيع.', 'Signature removed.'));
                    }}
                    className="inline-flex items-center gap-1 h-9 px-3 rounded-md border border-[#F5C5C3] text-[#8E2D2A] text-xs font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'إزالة', 'Remove')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F2A5C]">
                {tr(lang, 'ختم العيادة الرسمي', 'Official Clinic Stamp')}
              </h3>
              <p className="text-xs text-[#5B6877] mt-1">
                {tr(
                  lang,
                  'يُطبع بجانب التوقيع على الترويسة الطبية الرسمية للوصفات والموافقات (PNG/JPEG/WebP).',
                  'Printed beside the signature on official prescriptions and consent forms (PNG/JPEG/WebP).',
                )}
              </p>
            </div>
            <div className="h-28 rounded-md border border-dashed border-[#CBD4DF] bg-[#FAFBFD] flex items-center justify-center p-3">
              {stampUrl ? (
                <img src={stampUrl} alt="Clinic Stamp" className="max-h-20 max-w-full object-contain" />
              ) : (
                <span className="text-xs text-[#8A97A8]">{tr(lang, 'لا يوجد ختم مرفوع بعد', 'No clinic stamp uploaded')}</span>
              )}
            </div>
            {isAdmin && (
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-[#174A78] hover:bg-[#123A5E] text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'رفع صورة الختم', 'Upload Stamp')}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      handleUploadImage('stamp', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {stampUrl && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      setStampUrl('');
                      await savePatch({ clinic_stamp_url: '' }, tr(lang, 'تم إزالة الختم.', 'Stamp removed.'));
                    }}
                    className="inline-flex items-center gap-1 h-9 px-3 rounded-md border border-[#F5C5C3] text-[#8E2D2A] text-xs font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'إزالة', 'Remove')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DRUG CATALOG EDITOR */}
      {section === 'drugs' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F2A5C]">
              {tr(lang, 'قائمة الأدوية المخصصة للوصفات', 'Editable Dental Drug Catalog')}
            </h3>
            {isAdmin && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDrugs(DENTAL_DRUG_CATALOG)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-[#E1E6EC] text-xs text-[#5B6877] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'استعادة الافتراضي', 'Reset Defaults')}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    savePatch({ drug_catalog: JSON.stringify(drugs) }, tr(lang, 'تم حفظ قائمة الأدوية.', 'Drug catalog saved.'))
                  }
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-[#174A78] text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'حفظ التغييرات', 'Save Catalog')}</span>
                </button>
              </div>
            )}
          </div>

          {isAdmin && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-md bg-[#FAFBFD] border border-[#E1E6EC]">
              <input
                placeholder={tr(lang, 'اسم الدواء والتركيز', 'Drug name & strength')}
                value={newDrug.name}
                onChange={(e) => setNewDrug({ ...newDrug, name: e.target.value })}
                className="sm:col-span-3 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                dir="ltr"
              />
              <select
                value={newDrug.category}
                onChange={(e) => setNewDrug({ ...newDrug, category: e.target.value as Exclude<DrugCategoryKey, 'all'> })}
                className="sm:col-span-2 h-9 px-2 rounded border border-[#E1E6EC] bg-white text-xs"
              >
                {DRUG_CATEGORIES.filter((c) => c.key !== 'all').map((c) => (
                  <option key={c.key} value={c.key}>
                    {lang === 'ar' ? c.ar : c.en}
                  </option>
                ))}
              </select>
              <input
                placeholder={tr(lang, 'الجرعة الافتراضية', 'Default dose')}
                value={newDrug.defaultDose}
                onChange={(e) => setNewDrug({ ...newDrug, defaultDose: e.target.value })}
                className="sm:col-span-3 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                dir="ltr"
              />
              <input
                placeholder={tr(lang, 'المدة', 'Duration')}
                value={newDrug.defaultDuration}
                onChange={(e) => setNewDrug({ ...newDrug, defaultDuration: e.target.value })}
                className="sm:col-span-2 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                dir="ltr"
              />
              <button
                type="button"
                onClick={addDrug}
                className="sm:col-span-2 h-9 rounded bg-[#2E9D72] text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr(lang, 'إضافة', 'Add')}</span>
              </button>
            </div>
          )}

          <div className="divide-y divide-[#F0F2F5] max-h-[420px] overflow-y-auto border border-[#E1E6EC] rounded-md">
            {drugs.map((d, idx) => (
              <div key={d.id} className="p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs">
                <input
                  value={d.name}
                  onChange={(e) => setDrugs((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                  className="flex-1 min-w-[160px] h-8 px-2 rounded border border-[#E1E6EC] font-semibold text-[#0F2A5C]"
                  dir="ltr"
                />
                <input
                  value={d.defaultDose}
                  onChange={(e) => setDrugs((prev) => prev.map((x, i) => (i === idx ? { ...x, defaultDose: e.target.value } : x)))}
                  className="w-48 h-8 px-2 rounded border border-[#E1E6EC]"
                  dir="ltr"
                />
                <input
                  value={d.defaultDuration}
                  onChange={(e) => setDrugs((prev) => prev.map((x, i) => (i === idx ? { ...x, defaultDuration: e.target.value } : x)))}
                  className="w-24 h-8 px-2 rounded border border-[#E1E6EC]"
                  dir="ltr"
                />
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDrugs((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#D9534F] hover:bg-[#FCECEB] rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LAB CATALOG EDITOR */}
      {section === 'labs' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F2A5C]">
              {tr(lang, 'قائمة التحاليل المخبرية القابلة للتعديل', 'Editable Lab Tests Catalog')}
            </h3>
            {isAdmin && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setLabs(DENTAL_LAB_CATALOG)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-[#E1E6EC] text-xs text-[#5B6877] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'استعادة الافتراضي', 'Reset Defaults')}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    savePatch({ lab_catalog: JSON.stringify(labs) }, tr(lang, 'تم حفظ قائمة التحاليل.', 'Lab catalog saved.'))
                  }
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-[#174A78] text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'حفظ التغييرات', 'Save Catalog')}</span>
                </button>
              </div>
            )}
          </div>

          {isAdmin && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-md bg-[#FAFBFD] border border-[#E1E6EC]">
              <input
                placeholder={tr(lang, 'اسم التحليل / الفحص', 'Test name')}
                value={newLab.name}
                onChange={(e) => setNewLab({ ...newLab, name: e.target.value })}
                className="sm:col-span-4 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                dir="ltr"
              />
              <select
                value={newLab.category}
                onChange={(e) => setNewLab({ ...newLab, category: e.target.value as Exclude<LabCategoryKey, 'all'> })}
                className="sm:col-span-3 h-9 px-2 rounded border border-[#E1E6EC] bg-white text-xs"
              >
                {LAB_CATEGORIES.filter((c) => c.key !== 'all').map((c) => (
                  <option key={c.key} value={c.key}>
                    {lang === 'ar' ? c.ar : c.en}
                  </option>
                ))}
              </select>
              <input
                placeholder={tr(lang, 'ملاحظة افتراضية', 'Default note')}
                value={newLab.defaultNotesAr}
                onChange={(e) => setNewLab({ ...newLab, defaultNotesAr: e.target.value, defaultNotesEn: e.target.value })}
                className="sm:col-span-3 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
              />
              <button
                type="button"
                onClick={addLab}
                className="sm:col-span-2 h-9 rounded bg-[#2E9D72] text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr(lang, 'إضافة', 'Add')}</span>
              </button>
            </div>
          )}

          <div className="divide-y divide-[#F0F2F5] max-h-[420px] overflow-y-auto border border-[#E1E6EC] rounded-md">
            {labs.map((l, idx) => (
              <div key={l.id} className="p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs">
                <input
                  value={l.name}
                  onChange={(e) => setLabs((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                  className="flex-1 min-w-[160px] h-8 px-2 rounded border border-[#E1E6EC] font-semibold text-[#0F2A5C]"
                  dir="ltr"
                />
                <span className="text-[11px] text-[#5B6877] w-28 truncate">
                  {lang === 'ar' ? l.categoryLabelAr : l.categoryLabelEn}
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setLabs((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#D9534F] hover:bg-[#FCECEB] rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* REUSABLE RX BUNDLES */}
      {section === 'bundles' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F2A5C]">
              {tr(lang, 'حزم الوصفات الجاهزة', 'Reusable Rx Bundles')}
            </h3>
            {isAdmin && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBundles(DEFAULT_RX_BUNDLES)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-[#E1E6EC] text-xs text-[#5B6877] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'استعادة الافتراضي', 'Reset Defaults')}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    savePatch({ rx_bundles: JSON.stringify(bundles) }, tr(lang, 'تم حفظ حزم الوصفات.', 'Rx bundles saved.'))
                  }
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-[#174A78] text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'حفظ التغييرات', 'Save Bundles')}</span>
                </button>
              </div>
            )}
          </div>

          {isAdmin && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-md bg-[#FAFBFD] border border-[#E1E6EC]">
              <input
                placeholder={tr(lang, 'اسم الحزمة (عربي)', 'Bundle name (AR)')}
                value={newBundle.nameAr}
                onChange={(e) => setNewBundle({ ...newBundle, nameAr: e.target.value })}
                className="sm:col-span-3 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
              />
              <input
                placeholder={tr(lang, 'اسم الحزمة (إنجليزي)', 'Bundle name (EN)')}
                value={newBundle.nameEn}
                onChange={(e) => setNewBundle({ ...newBundle, nameEn: e.target.value })}
                className="sm:col-span-3 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                dir="ltr"
              />
              <select
                value={newBundle.rxType}
                onChange={(e) => setNewBundle({ ...newBundle, rxType: e.target.value as 'medication' | 'lab' | 'both' })}
                className="sm:col-span-2 h-9 px-2 rounded border border-[#E1E6EC] bg-white text-xs"
              >
                <option value="medication">{tr(lang, 'أدوية', 'Rx')}</option>
                <option value="lab">{tr(lang, 'تحاليل', 'Labs')}</option>
                <option value="both">{tr(lang, 'معاً', 'Both')}</option>
              </select>
              <input
                placeholder={tr(lang, 'التشخيص الافتراضي', 'Default diagnosis')}
                value={newBundle.diagnosisAr}
                onChange={(e) => setNewBundle({ ...newBundle, diagnosisAr: e.target.value, diagnosisEn: e.target.value })}
                className="sm:col-span-2 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
              />
              <button
                type="button"
                onClick={addBundle}
                className="sm:col-span-2 h-9 rounded bg-[#2E9D72] text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr(lang, 'إضافة', 'Add')}</span>
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {bundles.map((b, idx) => (
              <div key={b.id} className="p-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-[#0F2A5C]">
                    {lang === 'ar' ? b.nameAr : b.nameEn}
                  </div>
                  <div className="text-[11px] text-[#5B6877]">
                    {b.medications.length} Rx · {b.labTests.length} Labs
                    {b.diagnosisAr || b.diagnosisEn ? ` · ${lang === 'ar' ? b.diagnosisAr : b.diagnosisEn}` : ''}
                  </div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setBundles((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#D9534F] hover:bg-[#FCECEB] rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
