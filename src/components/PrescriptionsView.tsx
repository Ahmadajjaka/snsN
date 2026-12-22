import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileCheck2,
  FilePlus2,
  FlaskConical,
  History,
  Layers,
  MessageCircle,
  Pill,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  CONSENT_TEMPLATES,
  DEFAULT_RX_BUNDLES,
  type RxBundle,
} from '../data/consentTemplates';
import {
  DENTAL_DRUG_CATALOG,
  DENTAL_LAB_CATALOG,
  DRUG_CATEGORIES,
  LAB_CATEGORIES,
  QUICK_DIAGNOSES,
  QUICK_INSTRUCTIONS,
  type DrugCategoryKey,
  type FormularyDrug,
  type FormularyLabTest,
  type LabCategoryKey,
} from '../data/dentalFormulary';
import { apiFetch } from '../lib/api';
import { calculateAge, formatShortDate, tr } from '../lib/i18n';
import { exportElementToPdf } from '../lib/pdfExport';
import { evaluateRxSafety, getAlertText } from '../lib/rxSafety';
import { buildPrescriptionWhatsAppText, buildWhatsAppUrl } from '../lib/whatsapp';
import type {
  ConsentFormRecord,
  Lang,
  MedicalHistory,
  Patient,
  Prescription,
  PrescriptionLabTest,
  PrescriptionMedication,
  PrintDocPayload,
} from '../types';
import { ConfirmModal } from './ConfirmModal';
import { ConsentSheet } from './ConsentSheet';
import { PatientSearchPicker } from './PatientSearchPicker';
import { PrescriptionSheet } from './PrescriptionSheet';
import { SignaturePad } from './SignaturePad';

interface PrescriptionsViewProps {
  lang: Lang;
  patients: Patient[];
  clinicSettings: Record<string, string>;
  onPrint: (doc: PrintDocPayload) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type RxMode = 'medication' | 'lab' | 'both';
type PatientSource = 'registered' | 'walkin';

const DEFAULT_DOCTOR = 'Dr. Maysam Alhaj Hamdo';
const DEFAULT_SPECIALTY = 'Dental Surgery & Aesthetic Dentistry';

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  try {
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function PrescriptionsView({
  lang,
  patients,
  clinicSettings,
  onPrint,
  onNotify,
}: PrescriptionsViewProps) {
  const [subTab, setSubTab] = useState<'generator' | 'consent' | 'history'>('generator');

  // Dynamic editable catalogs from Settings (falling back cleanly to built-ins)
  const drugCatalog = useMemo<FormularyDrug[]>(() => {
    const custom = safeParseJson<FormularyDrug[]>(clinicSettings.drug_catalog, []);
    return Array.isArray(custom) && custom.length > 0 ? custom : DENTAL_DRUG_CATALOG;
  }, [clinicSettings.drug_catalog]);

  const labCatalog = useMemo<FormularyLabTest[]>(() => {
    const custom = safeParseJson<FormularyLabTest[]>(clinicSettings.lab_catalog, []);
    return Array.isArray(custom) && custom.length > 0 ? custom : DENTAL_LAB_CATALOG;
  }, [clinicSettings.lab_catalog]);

  const rxBundles = useMemo<RxBundle[]>(() => {
    const custom = safeParseJson<RxBundle[]>(clinicSettings.rx_bundles, []);
    return Array.isArray(custom) && custom.length > 0 ? custom : DEFAULT_RX_BUNDLES;
  }, [clinicSettings.rx_bundles]);

  // Generator state
  const [rxMode, setRxMode] = useState<RxMode>('both');
  const [paperFormat, setPaperFormat] = useState<'A4' | 'A5'>('A4');
  const [patientSource, setPatientSource] = useState<PatientSource>(
    patients.length > 0 ? 'registered' : 'walkin',
  );
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(patients[0] || null);
  const [patientHistory, setPatientHistory] = useState<MedicalHistory | null>(null);
  const [walkIn, setWalkIn] = useState<{
    name: string;
    phone: string;
    age: string;
    gender: '' | 'female' | 'male';
  }>({ name: '', phone: '', age: '', gender: '' });

  const [doctorName, setDoctorName] = useState(DEFAULT_DOCTOR);
  const [doctorSpecialty, setDoctorSpecialty] = useState(DEFAULT_SPECIALTY);
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rxNumber, setRxNumber] = useState(() => `DRAFT-${new Date().getFullYear()}`);
  const [diagnosis, setDiagnosis] = useState('');
  const [instructions, setInstructions] = useState('');
  const [medications, setMedications] = useState<PrescriptionMedication[]>([]);
  const [labTests, setLabTests] = useState<PrescriptionLabTest[]>([]);

  // Drug & lab selector state
  const [drugCategory, setDrugCategory] = useState<DrugCategoryKey>('all');
  const [drugSearch, setDrugSearch] = useState('');
  const [labCategory, setLabCategory] = useState<LabCategoryKey>('all');
  const [labSearch, setLabSearch] = useState('');
  const [customLabName, setCustomLabName] = useState('');
  const [customLabCategory, setCustomLabCategory] = useState('');
  const [customLabNotes, setCustomLabNotes] = useState('');

  // Consent form state
  const [consentId, setConsentId] = useState(CONSENT_TEMPLATES[0].id);
  const [consentToothRef, setConsentToothRef] = useState('');
  const [consentExtraNotes, setConsentExtraNotes] = useState('');
  const [consentClauses, setConsentClauses] = useState<string[]>(
    lang === 'ar' ? CONSENT_TEMPLATES[0].clausesAr : CONSENT_TEMPLATES[0].clausesEn,
  );
  const [consentSignature, setConsentSignature] = useState('');
  const [savingConsent, setSavingConsent] = useState(false);
  const [savedConsents, setSavedConsents] = useState<ConsentFormRecord[]>([]);
  const consentPreviewRef = useRef<HTMLDivElement | null>(null);

  // Action states
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const previewRef = useRef<HTMLDivElement | null>(null);

  // Saved history state
  const [historyItems, setHistoryItems] = useState<Prescription[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyType, setHistoryType] = useState<'all' | RxMode>('all');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Prescription | null>(null);

  // Fetch lightweight medical history whenever selected registered patient changes
  useEffect(() => {
    if (patientSource !== 'registered' || !selectedPatient?.id) {
      setPatientHistory(null);
      return;
    }
    let cancelled = false;
    apiFetch<{ medicalHistory: MedicalHistory | null }>(
      `/api/patients/${encodeURIComponent(selectedPatient.id)}/medical-summary`,
    )
      .then((res) => {
        if (!cancelled) setPatientHistory(res.medicalHistory);
      })
      .catch(() => {
        if (!cancelled) setPatientHistory(null);
      });
    return () => {
      cancelled = true;
    };
  }, [patientSource, selectedPatient?.id]);

  // Sync consent template clauses when template or language changes
  const activeConsentTemplate = useMemo(
    () => CONSENT_TEMPLATES.find((t) => t.id === consentId) || CONSENT_TEMPLATES[0],
    [consentId],
  );
  useEffect(() => {
    setConsentClauses(lang === 'ar' ? activeConsentTemplate.clausesAr : activeConsentTemplate.clausesEn);
  }, [activeConsentTemplate, lang]);

  const loadHistory = async (q = historyQuery, type = historyType) => {
    setHistoryLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (q.trim()) qs.set('q', q.trim());
      if (type !== 'all') qs.set('type', type);
      const res = await apiFetch<{ total: number; prescriptions: Prescription[] }>(
        `/api/prescriptions?${qs.toString()}`,
      );
      setHistoryItems(res.prescriptions);
      setHistoryTotal(res.total);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'history') {
      const timer = window.setTimeout(() => loadHistory(historyQuery, historyType), 180);
      return () => window.clearTimeout(timer);
    }
  }, [subTab, historyQuery, historyType]);

  const filteredDrugs = useMemo(() => {
    const q = drugSearch.trim().toLowerCase();
    return drugCatalog.filter((d) => {
      if (drugCategory !== 'all' && d.category !== drugCategory) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        (d.defaultNotesAr || '').toLowerCase().includes(q) ||
        (d.defaultNotesEn || '').toLowerCase().includes(q)
      );
    });
  }, [drugCatalog, drugCategory, drugSearch]);

  const filteredLabs = useMemo(() => {
    const q = labSearch.trim().toLowerCase();
    return labCatalog.filter((t) => {
      if (labCategory !== 'all' && t.category !== labCategory) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.categoryLabelEn || '').toLowerCase().includes(q) ||
        (t.categoryLabelAr || '').toLowerCase().includes(q)
      );
    });
  }, [labCatalog, labCategory, labSearch]);

  const activePatientName =
    patientSource === 'registered' ? selectedPatient?.full_name || '' : walkIn.name;
  const activePatientCode =
    patientSource === 'registered' ? selectedPatient?.patient_code || '' : 'WALK-IN';
  const activePatientPhone =
    patientSource === 'registered' ? selectedPatient?.phone || '' : walkIn.phone;
  const activePatientAge =
    patientSource === 'registered'
      ? selectedPatient
        ? calculateAge(selectedPatient.birth_date)
        : null
      : walkIn.age.trim()
      ? Number(walkIn.age)
      : null;
  const activePatientGender: '' | 'female' | 'male' =
    patientSource === 'registered' ? selectedPatient?.gender || '' : walkIn.gender;

  const visibleMeds = rxMode === 'lab' ? [] : medications.filter((m) => m.name.trim());
  const visibleLabs = rxMode === 'medication' ? [] : labTests.filter((l) => l.name.trim());

  // Live safety evaluation against selected patient's medical history
  const safetyAlerts = useMemo(
    () => (patientSource === 'registered' ? evaluateRxSafety(visibleMeds, patientHistory) : []),
    [patientSource, visibleMeds, patientHistory],
  );
  const flaggedDrugNames = useMemo(
    () => new Set(safetyAlerts.map((a) => (a.drugName || '').toLowerCase()).filter(Boolean)),
    [safetyAlerts],
  );

  // WhatsApp deep link for prescription summary
  const waRxUrl = useMemo(() => {
    if (!activePatientPhone || (visibleMeds.length === 0 && visibleLabs.length === 0)) return null;
    return buildWhatsAppUrl(
      activePatientPhone,
      buildPrescriptionWhatsAppText({
        lang,
        doctorName: doctorName.trim() || DEFAULT_DOCTOR,
        patientName: activePatientName || tr(lang, 'المريض', 'Patient'),
        rxNumber,
        medications: visibleMeds,
        labTests: visibleLabs,
        instructions,
      }),
    );
  }, [activePatientPhone, activePatientName, doctorName, rxNumber, visibleMeds, visibleLabs, instructions, lang]);

  const applyBundle = (bundle: RxBundle) => {
    setRxMode(bundle.rxType);
    setDiagnosis(lang === 'ar' ? bundle.diagnosisAr : bundle.diagnosisEn);
    setMedications(bundle.medications.map((m) => ({ ...m })));
    setLabTests(bundle.labTests.map((l) => ({ ...l })));
    setInstructions(lang === 'ar' ? bundle.instructionsAr : bundle.instructionsEn);
    onNotify(
      tr(lang, `تم تطبيق حزمة «${bundle.nameAr}».`, `Applied bundle "${bundle.nameEn}".`),
    );
  };

  const addDrugFromCatalog = (drug: FormularyDrug) => {
    setMedications((prev) => {
      if (prev.some((m) => m.name.toLowerCase() === drug.name.toLowerCase())) return prev;
      return [
        ...prev,
        {
          name: drug.name,
          dose: drug.defaultDose,
          duration: drug.defaultDuration,
          notes: lang === 'ar' ? drug.defaultNotesAr : drug.defaultNotesEn,
        },
      ];
    });
  };

  const addBlankDrug = () => {
    setMedications((prev) => [...prev, { name: '', dose: '', duration: '', notes: '' }]);
  };

  const updateDrug = (idx: number, patch: Partial<PrescriptionMedication>) => {
    setMedications((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  const removeDrug = (idx: number) => {
    setMedications((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleLabFromCatalog = (test: FormularyLabTest) => {
    setLabTests((prev) => {
      const exists = prev.some((l) => l.name.toLowerCase() === test.name.toLowerCase());
      if (exists) {
        return prev.filter((l) => l.name.toLowerCase() !== test.name.toLowerCase());
      }
      return [
        ...prev,
        {
          name: test.name,
          category: lang === 'ar' ? test.categoryLabelAr : test.categoryLabelEn,
          notes: lang === 'ar' ? test.defaultNotesAr : test.defaultNotesEn,
        },
      ];
    });
  };

  const addCustomLab = () => {
    const trimmed = customLabName.trim();
    if (!trimmed) return;
    setLabTests((prev) => [
      ...prev,
      {
        name: trimmed,
        category: customLabCategory.trim() || tr(lang, 'مخصص', 'Custom'),
        notes: customLabNotes.trim(),
      },
    ]);
    setCustomLabName('');
    setCustomLabCategory('');
    setCustomLabNotes('');
  };

  const updateLab = (idx: number, patch: Partial<PrescriptionLabTest>) => {
    setLabTests((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const removeLab = (idx: number) => {
    setLabTests((prev) => prev.filter((_, i) => i !== idx));
  };

  const resetGenerator = () => {
    setRxNumber(`DRAFT-${new Date().getFullYear()}`);
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDoctorName(DEFAULT_DOCTOR);
    setDoctorSpecialty(DEFAULT_SPECIALTY);
    setDiagnosis('');
    setInstructions('');
    setMedications([]);
    setLabTests([]);
    setWalkIn({ name: '', phone: '', age: '', gender: '' });
  };

  const buildPrintPayload = (overrideRxNumber?: string): PrintDocPayload => ({
    kind: 'prescription',
    prescription: {
      id: 'preview',
      rx_number: overrideRxNumber || rxNumber,
      patient_id: selectedPatient?.id || '',
      doctor_name: doctorName.trim() || DEFAULT_DOCTOR,
      rx_type:
        visibleMeds.length > 0 && visibleLabs.length > 0
          ? 'both'
          : visibleLabs.length > 0
          ? 'lab'
          : 'medication',
      diagnosis,
      medications_json: JSON.stringify(visibleMeds),
      lab_tests_json: JSON.stringify(visibleLabs),
      instructions,
      issue_date: issueDate,
    },
    patientName: activePatientName || tr(lang, 'مريض', 'Patient'),
    patientCode: activePatientCode || '—',
    patientPhone: activePatientPhone,
    patientAge: activePatientAge,
    patientGender: activePatientGender || undefined,
  });

  const handleSaveToPatient = async (): Promise<Prescription | null> => {
    if (patientSource !== 'registered' || !selectedPatient) {
      onNotify(
        tr(
          lang,
          'لحفظ الوصفة في الأرشيف يرجى اختيار مريض مسجل، أو يمكنك الطباعة وتصدير PDF مباشرة لمريض زائر.',
          'Select a registered patient to save to their dossier, or print/export PDF directly for walk-in patients.',
        ),
        'error',
      );
      return null;
    }
    if (visibleMeds.length === 0 && visibleLabs.length === 0) {
      onNotify(
        tr(lang, 'يرجى إضافة دواء واحد أو تحليل مخبري واحد على الأقل.', 'Please add at least one medication or lab test.'),
        'error',
      );
      return null;
    }
    const invalidMed = visibleMeds.find((m) => !m.dose.trim() || !m.duration.trim());
    if (invalidMed) {
      onNotify(
        tr(
          lang,
          `يرجى إدخال الجرعة والمدة للدواء "${invalidMed.name}".`,
          `Please enter dose and duration for "${invalidMed.name}".`,
        ),
        'error',
      );
      return null;
    }
    setSaving(true);
    try {
      const created = await apiFetch<Prescription>('/api/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatient.id,
          rxType: rxMode,
          doctorName: doctorName.trim() || DEFAULT_DOCTOR,
          diagnosis,
          instructions,
          issueDate,
          medications: visibleMeds,
          labTests: visibleLabs,
        }),
      });
      setRxNumber(created.rx_number);
      onNotify(
        tr(
          lang,
          `تم حفظ الوصفة ${created.rx_number} في ملف ${selectedPatient.full_name}.`,
          `Saved ${created.rx_number} to ${selectedPatient.full_name}'s dossier.`,
        ),
      );
      return created;
    } catch (err) {
      onNotify((err as Error).message, 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleDirectPdfDownload = async () => {
    const targetRef = subTab === 'consent' ? consentPreviewRef.current : previewRef.current;
    if (!targetRef) return;
    if (subTab === 'generator' && visibleMeds.length === 0 && visibleLabs.length === 0) {
      onNotify(
        tr(lang, 'يرجى إضافة دواء أو تحليل قبل تصدير PDF.', 'Add at least one medication or lab test before exporting PDF.'),
        'error',
      );
      return;
    }
    setExportingPdf(true);
    try {
      const fileName =
        subTab === 'consent'
          ? `DR_MAYSAM_Consent_${activeConsentTemplate.id}_${issueDate}.pdf`
          : `DR_MAYSAM_Rx_${(rxNumber || 'RX').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
      await exportElementToPdf(targetRef, fileName);
      onNotify(tr(lang, 'تم تنزيل ملف PDF بنجاح.', 'PDF exported successfully.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const loadConsents = async () => {
    try {
      const res = await apiFetch<{ consents: ConsentFormRecord[] }>('/api/consents?limit=40');
      setSavedConsents(res.consents);
    } catch {
      // silent
    }
  };

  useEffect(() => {
    if (subTab === 'consent') {
      loadConsents();
    }
  }, [subTab]);

  const handleSaveConsent = async () => {
    const activePatientId = patientSource === 'registered' ? selectedPatient?.id || '' : '';
    if (!activePatientId) {
      onNotify(
        tr(lang, 'يرجى اختيار مريض مسجّل لحفظ الموافقة الموقّعة في ملفه.', 'Select a registered patient to save the signed consent to their dossier.'),
        'error',
      );
      return;
    }
    const cleanClauses = consentClauses.map((c) => c.trim()).filter(Boolean);
    if (cleanClauses.length === 0) {
      onNotify(tr(lang, 'أضف بنداً واحداً على الأقل.', 'Add at least one consent clause.'), 'error');
      return;
    }
    setSavingConsent(true);
    try {
      const res = await apiFetch<{ id: string; consent_number: string }>('/api/consents', {
        method: 'POST',
        body: JSON.stringify({
          patientId: activePatientId,
          templateKey: consentId,
          title: lang === 'ar' ? activeConsentTemplate.titleAr : activeConsentTemplate.titleEn,
          procedureLabel:
            lang === 'ar' ? activeConsentTemplate.procedureLabelAr : activeConsentTemplate.procedureLabelEn,
          clauses: cleanClauses,
          toothRef: consentToothRef.trim(),
          extraNotes: consentExtraNotes.trim(),
          issueDate,
          doctorName: doctorName.trim() || DEFAULT_DOCTOR,
          patientSignatureData: consentSignature,
        }),
      });
      onNotify(
        tr(
          lang,
          `تم حفظ الموافقة الموقّعة (${res.consent_number}) في ملف المريض.`,
          `Signed consent (${res.consent_number}) saved to patient dossier.`,
        ),
      );
      setConsentSignature('');
      loadConsents();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSavingConsent(false);
    }
  };

  const handleDeleteConsent = async (id: string) => {
    try {
      await apiFetch(`/api/consents/${id}`, { method: 'DELETE' });
      onNotify(tr(lang, 'تم حذف نموذج الموافقة.', 'Consent form removed.'));
      loadConsents();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleOpenPrintStudio = () => {
    if (subTab === 'consent') {
      onPrint({
        kind: 'consent',
        title: lang === 'ar' ? activeConsentTemplate.titleAr : activeConsentTemplate.titleEn,
        procedureLabel:
          lang === 'ar' ? activeConsentTemplate.procedureLabelAr : activeConsentTemplate.procedureLabelEn,
        clauses: consentClauses,
        toothRef: consentToothRef.trim() || undefined,
        extraNotes: consentExtraNotes.trim() || undefined,
        issueDate,
        doctorName: doctorName.trim() || DEFAULT_DOCTOR,
        patientName: activePatientName || '',
        patientCode: activePatientCode,
        patientPhone: activePatientPhone,
        patientAge: activePatientAge,
        patientGender: activePatientGender,
        patientSignatureData: consentSignature || undefined,
      });
      return;
    }
    if (visibleMeds.length === 0 && visibleLabs.length === 0) {
      onNotify(
        tr(lang, 'يرجى إضافة دواء أو تحليل قبل الطباعة.', 'Add at least one medication or lab test before printing.'),
        'error',
      );
      return;
    }
    onPrint(buildPrintPayload());
  };

  const loadIntoGenerator = (rx: Prescription) => {
    const meds = safeParseJson<PrescriptionMedication[]>(rx.medications_json, []);
    const labs = safeParseJson<PrescriptionLabTest[]>(rx.lab_tests_json, []);
    setRxMode(
      meds.length > 0 && labs.length > 0 ? 'both' : labs.length > 0 ? 'lab' : 'medication',
    );
    setMedications(meds);
    setLabTests(labs);
    setDiagnosis(rx.diagnosis || '');
    setInstructions(rx.instructions || '');
    setDoctorName(rx.doctor_name || DEFAULT_DOCTOR);
    setIssueDate(rx.issue_date || new Date().toISOString().slice(0, 10));
    setRxNumber(rx.rx_number);
    if (rx.patient_name) {
      setPatientSource('registered');
      setSelectedPatient({
        id: rx.patient_id,
        patient_code: rx.patient_code || '',
        full_name: rx.patient_name,
        gender: rx.patient_gender || 'female',
        birth_date: rx.patient_birth_date || '',
        phone: rx.patient_phone || '',
        address: '',
        avatar_url: '',
        notes: '',
        created_at: '',
        updated_at: '',
      });
    }
    setSubTab('generator');
  };

  const confirmDeletePrescription = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/prescriptions/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onNotify(tr(lang, 'تم حذف الوصفة بنجاح.', 'Prescription deleted.'));
      loadHistory(historyQuery, historyType);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const typeLabel = (t?: string) =>
    t === 'lab'
      ? tr(lang, 'تحاليل طبية', 'Lab Request')
      : t === 'both'
      ? tr(lang, 'أدوية + تحاليل', 'Rx & Labs')
      : tr(lang, 'أدوية (Rx)', 'Medication Rx');

  const hasAllergyFlag =
    patientHistory?.allergies &&
    !['لا يوجد', 'none', 'no', 'n/a', '-', '—'].includes(patientHistory.allergies.trim().toLowerCase());

  const renderPatientPickerBlock = () => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-[#0F2A5C]">
          {tr(lang, 'بيانات المريض', 'Patient Information')}
        </label>
        <div className="flex items-center gap-1 p-0.5 bg-[#F3F5F7] rounded text-[11px]">
          <button
            type="button"
            onClick={() => setPatientSource('registered')}
            className={`px-2.5 py-1.5 rounded cursor-pointer ${
              patientSource === 'registered' ? 'bg-white font-semibold text-[#0F2A5C] shadow-xs' : 'text-[#5B6877]'
            }`}
          >
            {tr(lang, 'مريض مسجل', 'Registered')}
          </button>
          <button
            type="button"
            onClick={() => setPatientSource('walkin')}
            className={`px-2.5 py-1.5 rounded cursor-pointer ${
              patientSource === 'walkin' ? 'bg-white font-semibold text-[#0F2A5C] shadow-xs' : 'text-[#5B6877]'
            }`}
          >
            {tr(lang, 'مريض زائر', 'Walk-In')}
          </button>
        </div>
      </div>

      {patientSource === 'registered' ? (
        <PatientSearchPicker
          lang={lang}
          value={selectedPatient?.id || ''}
          initialPatients={patients}
          selectedPatientHint={selectedPatient}
          onSelect={(p) => setSelectedPatient(p)}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={walkIn.name}
            onChange={(e) => setWalkIn((w) => ({ ...w, name: e.target.value }))}
            placeholder={tr(lang, 'اسم المريض الكامل', 'Full patient name')}
            className="h-10 px-3 rounded-md border border-[#E1E6EC] text-xs"
          />
          <input
            type="text"
            value={walkIn.phone}
            onChange={(e) => setWalkIn((w) => ({ ...w, phone: e.target.value }))}
            placeholder={tr(lang, 'رقم الهاتف (اختياري)', 'Phone (optional)')}
            className="h-10 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono"
            dir="ltr"
          />
          <input
            type="number"
            min={0}
            max={120}
            value={walkIn.age}
            onChange={(e) => setWalkIn((w) => ({ ...w, age: e.target.value }))}
            placeholder={tr(lang, 'العمر (سنوات)', 'Age (years)')}
            className="h-10 px-3 rounded-md border border-[#E1E6EC] text-xs tabular-nums"
          />
          <select
            value={walkIn.gender}
            onChange={(e) => setWalkIn((w) => ({ ...w, gender: e.target.value as '' | 'female' | 'male' }))}
            className="h-10 px-3 rounded-md border border-[#E1E6EC] text-xs"
          >
            <option value="">{tr(lang, 'الجنس (اختياري)', 'Gender (optional)')}</option>
            <option value="female">{tr(lang, 'أنثى', 'Female')}</option>
            <option value="male">{tr(lang, 'ذكر', 'Male')}</option>
          </select>
        </div>
      )}

      {/* Patient Medical Safety Profile Strip */}
      {patientSource === 'registered' && patientHistory && (hasAllergyFlag || patientHistory.pregnant || patientHistory.chronic_diseases) && (
        <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
          {hasAllergyFlag && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#F5C5C3] bg-[#FCECEB] text-[#8E2D2A] font-semibold">
              <AlertTriangle className="w-3 h-3" />
              {tr(lang, 'حساسية:', 'Allergy:')} {patientHistory.allergies}
            </span>
          )}
          {Boolean(patientHistory.pregnant) && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E8D7B2] bg-[#FAF7F0] text-[#8E6F36] font-semibold">
              {tr(lang, 'مريضة حامل', 'Pregnant')}
            </span>
          )}
          {patientHistory.chronic_diseases && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#D4DFEA] bg-[#F2F6FA] text-[#174A78] font-medium">
              {tr(lang, 'أمراض مزمنة:', 'Chronic:')} {patientHistory.chronic_diseases}
            </span>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white rounded-lg border border-[#E1E6EC] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab('generator')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
              subTab === 'generator' ? 'bg-white text-[#0F2A5C] shadow-sm' : 'text-[#5B6877] hover:text-[#0F2A5C]'
            }`}
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>{tr(lang, 'مولّد الوصفات والتحاليل', 'Rx Generator')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('consent')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
              subTab === 'consent' ? 'bg-white text-[#0F2A5C] shadow-sm' : 'text-[#5B6877] hover:text-[#0F2A5C]'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>{tr(lang, 'نماذج الموافقة الطبية', 'Consent Forms')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
              subTab === 'history' ? 'bg-white text-[#0F2A5C] shadow-sm' : 'text-[#5B6877] hover:text-[#0F2A5C]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{tr(lang, 'سجل الوصفات', 'Saved History')}</span>
          </button>
        </div>

        {(subTab === 'generator' || subTab === 'consent') && (
          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'generator' && (
              <>
                <button
                  type="button"
                  onClick={resetGenerator}
                  className="inline-flex items-center gap-1.5 h-10 px-3 rounded-md border border-[#E1E6EC] bg-white hover:bg-[#F3F5F7] text-xs font-medium text-[#5B6877] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'جديد', 'New')}</span>
                </button>
                {waRxUrl && (
                  <a
                    href={waRxUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-10 px-3 rounded-md border border-[#2E9D72]/40 bg-[#F2FBF7] hover:bg-[#E1F5EC] text-[#1B6E4E] text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'واتساب', 'WhatsApp')}</span>
                  </a>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveToPatient}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-md bg-[#2E9D72] hover:bg-[#25845F] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? tr(lang, 'جاري الحفظ...', 'Saving...') : tr(lang, 'حفظ بملف المريض', 'Save to Dossier')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleDirectPdfDownload}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-md bg-[#174A78] hover:bg-[#123A5E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingPdf ? tr(lang, 'جاري التصدير...', 'Exporting...') : tr(lang, 'تحميل PDF', 'Export PDF')}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenPrintStudio}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-md bg-[#0F2A5C] hover:bg-[#174A78] text-[#F3DFB5] text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{tr(lang, 'طباعة / معاينة', 'Print Preview')}</span>
            </button>
          </div>
        )}
      </div>

      {/* ================= GENERATOR WORKSPACE ================= */}
      {subTab === 'generator' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* COMPOSER COLUMN */}
          <div className="xl:col-span-6 space-y-4">
            {/* LIVE CLINICAL SAFETY WARNINGS */}
            {safetyAlerts.length > 0 && (
              <div className="rounded-lg border border-[#F5C5C3] bg-[#FCECEB] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#8E2D2A]">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    {tr(
                      lang,
                      `تنبيهات سلامة دوائية (${safetyAlerts.length}) — يرجى المراجعة قبل الطباعة`,
                      `Clinical Safety Alerts (${safetyAlerts.length}) — Review before issuing`,
                    )}
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs">
                  {safetyAlerts.map((alert, i) => (
                    <li
                      key={i}
                      className={`p-2 rounded border ${
                        alert.severity === 'critical'
                          ? 'bg-white border-[#E7A8A5] text-[#8E2D2A] font-medium'
                          : 'bg-[#FFFBF2] border-[#E8D7B2] text-[#8E6F36]'
                      }`}
                    >
                      {getAlertText(alert, lang)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* REUSABLE RX BUNDLES */}
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0F2A5C]">
                <Layers className="w-4 h-4 text-[#C7A76C]" />
                <span>{tr(lang, 'حزم الوصفات الجاهزة (بنقرة واحدة)', 'One-Click Reusable Rx Bundles')}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {rxBundles.map((bundle) => (
                  <button
                    key={bundle.id}
                    type="button"
                    onClick={() => applyBundle(bundle)}
                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] hover:border-[#C7A76C] hover:bg-[#FAF7F0] text-xs font-medium text-[#0F2A5C] cursor-pointer transition-colors"
                  >
                    {lang === 'ar' ? bundle.nameAr : bundle.nameEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Document Type & Doctor Meta */}
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { key: 'medication', icon: Pill, ar: 'أدوية (Rx)', en: 'Medications (Rx)' },
                    { key: 'lab', icon: FlaskConical, ar: 'تحاليل طبية', en: 'Lab Tests' },
                    { key: 'both', icon: FilePlus2, ar: 'أدوية + تحاليل', en: 'Combined' },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = rxMode === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setRxMode(item.key)}
                      className={`flex items-center justify-center gap-1.5 h-10 px-2 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0F2A5C] text-white border-[#0F2A5C]'
                          : 'bg-[#FAFBFD] text-[#5B6877] border-[#E1E6EC] hover:border-[#174A78]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tr(lang, item.ar, item.en)}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#E1E6EC]">{renderPatientPickerBlock()}</div>

              {/* Doctor, Issue Date, Diagnosis */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#E1E6EC]">
                <div>
                  <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                    {tr(lang, 'اسم الطبيبة / الطبيب', 'Doctor Name')}
                  </label>
                  <input
                    type="text"
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs font-semibold text-[#0F2A5C]"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                    {tr(lang, 'تاريخ الإصدار', 'Issue Date')}
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono tabular-nums"
                    dir="ltr"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                    {tr(lang, 'المسمى / التخصص على الترويسة', 'Letterhead Specialty Line')}
                  </label>
                  <input
                    type="text"
                    value={doctorSpecialty}
                    onChange={(e) => setDoctorSpecialty(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs text-[#5B6877]"
                    dir="ltr"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-[11px] font-medium text-[#5B6877]">
                    {tr(lang, 'التشخيص السريري', 'Clinical Diagnosis')}
                  </label>
                  <input
                    type="text"
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder={tr(lang, 'مثال: التهاب عصب حاد، تقييم قبل الزرع...', 'e.g. Irreversible pulpitis, pre-implant assessment...')}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_DIAGNOSES.map((qd) => (
                      <button
                        key={qd.en}
                        type="button"
                        onClick={() => setDiagnosis(lang === 'ar' ? qd.ar : qd.en)}
                        className="px-2 py-1 text-[11px] rounded border border-[#E1E6EC] bg-[#F8FAFC] hover:border-[#174A78] hover:text-[#174A78] text-[#5B6877] cursor-pointer"
                      >
                        {lang === 'ar' ? qd.ar : qd.en}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* CUSTOMIZED DRUG SELECTOR */}
            {rxMode !== 'lab' && (
              <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-xl font-bold text-[#174A78] leading-none"
                      style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
                      dir="ltr"
                    >
                      ℞
                    </span>
                    <h3 className="text-xs font-bold text-[#0F2A5C]">
                      {tr(lang, 'اختيار الأدوية المخصصة للأسنان', 'Customized Dental Drug Selector')}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={addBlankDrug}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#174A78]/30 bg-[#F2F6FA] hover:bg-[#E5EEF6] text-[11px] font-semibold text-[#174A78] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'إضافة دواء مخصص', 'Custom Drug')}</span>
                  </button>
                </div>

                <div className="relative">
                  <Search
                    className={`w-3.5 h-3.5 text-[#8A97A8] absolute top-1/2 -translate-y-1/2 ${
                      lang === 'ar' ? 'right-3' : 'left-3'
                    }`}
                  />
                  <input
                    type="text"
                    value={drugSearch}
                    onChange={(e) => setDrugSearch(e.target.value)}
                    placeholder={tr(lang, 'ابحث عن دواء (Amoxicillin, Ibuprofen, Chlorhexidine...)', 'Search drug name or usage...')}
                    className={`w-full h-10 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs focus:outline-none focus:border-[#174A78] ${
                      lang === 'ar' ? 'pr-8 pl-3' : 'pl-8 pr-3'
                    }`}
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {DRUG_CATEGORIES.map((cat) => (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setDrugCategory(cat.key)}
                      className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer ${
                        drugCategory === cat.key
                          ? 'bg-[#174A78] text-white border-[#174A78]'
                          : 'bg-white text-[#5B6877] border-[#E1E6EC] hover:border-[#174A78]'
                      }`}
                    >
                      {lang === 'ar' ? cat.ar : cat.en}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto p-0.5">
                  {filteredDrugs.map((drug) => {
                    const added = medications.some((m) => m.name.toLowerCase() === drug.name.toLowerCase());
                    return (
                      <button
                        key={drug.id}
                        type="button"
                        onClick={() => addDrugFromCatalog(drug)}
                        className={`text-left px-3 py-2.5 rounded-md border text-xs transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                          added
                            ? 'bg-[#F2FBF7] border-[#2E9D72]/50 text-[#1B6E4E]'
                            : 'bg-[#FAFBFD] border-[#E1E6EC] hover:border-[#174A78] hover:bg-white text-[#29323D]'
                        }`}
                        dir="ltr"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{drug.name}</div>
                          <div className="text-[10px] text-[#5B6877] truncate">
                            {drug.defaultDose} · {drug.defaultDuration}
                          </div>
                        </div>
                        {added ? (
                          <Check className="w-3.5 h-3.5 text-[#2E9D72] shrink-0 mt-0.5" />
                        ) : (
                          <Plus className="w-3.5 h-3.5 text-[#8A97A8] shrink-0 mt-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {medications.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-[#E1E6EC]">
                    <div className="text-[11px] font-bold text-[#0F2A5C]">
                      {tr(lang, `الأدوية المضافة (${medications.length})`, `Selected Medications (${medications.length})`)}
                    </div>
                    {medications.map((med, idx) => {
                      const isFlagged = flaggedDrugNames.has(med.name.trim().toLowerCase());
                      return (
                        <div
                          key={idx}
                          className={`p-2.5 rounded-md border space-y-2 ${
                            isFlagged ? 'border-[#E7A8A5] bg-[#FCECEB]/60' : 'border-[#E1E6EC] bg-[#FAFBFD]'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-[#C7A76C] shrink-0">#{idx + 1}</span>
                            <input
                              type="text"
                              value={med.name}
                              onChange={(e) => updateDrug(idx, { name: e.target.value })}
                              placeholder={tr(lang, 'اسم الدواء والتركيز', 'Medication name & strength')}
                              className="flex-1 h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs font-semibold text-[#0F2A5C]"
                              dir="ltr"
                            />
                            {isFlagged && <AlertTriangle className="w-4 h-4 text-[#D9534F] shrink-0" />}
                            <button
                              type="button"
                              onClick={() => removeDrug(idx)}
                              className="p-1.5 rounded text-[#D9534F] hover:bg-[#FCECEB] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={med.dose}
                              onChange={(e) => updateDrug(idx, { dose: e.target.value })}
                              placeholder={tr(lang, 'الجرعة والتكرار', 'Dose & frequency')}
                              className="h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                            />
                            <input
                              type="text"
                              value={med.duration}
                              onChange={(e) => updateDrug(idx, { duration: e.target.value })}
                              placeholder={tr(lang, 'المدة (مثال: 7 أيام)', 'Duration (e.g. 7 days)')}
                              className="h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                            />
                          </div>
                          <input
                            type="text"
                            value={med.notes || ''}
                            onChange={(e) => updateDrug(idx, { notes: e.target.value })}
                            placeholder={tr(lang, 'ملاحظة للمريض (اختياري)', 'Patient note (optional)')}
                            className="w-full h-9 px-2.5 rounded border border-[#E1E6EC] bg-white text-[11px]"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* CUSTOMIZED LAB TEST SELECTOR */}
            {rxMode !== 'medication' && (
              <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-[#174A78]" />
                  <h3 className="text-xs font-bold text-[#0F2A5C]">
                    {tr(lang, 'اختيار التحاليل والفحوصات المخبرية', 'Customized Lab Test Selector')}
                  </h3>
                </div>

                <div className="relative">
                  <Search
                    className={`w-3.5 h-3.5 text-[#8A97A8] absolute top-1/2 -translate-y-1/2 ${
                      lang === 'ar' ? 'right-3' : 'left-3'
                    }`}
                  />
                  <input
                    type="text"
                    value={labSearch}
                    onChange={(e) => setLabSearch(e.target.value)}
                    placeholder={tr(lang, 'ابحث عن تحليل (CBC, HbA1c, Vitamin D, PT/INR...)', 'Search lab test or panel...')}
                    className={`w-full h-10 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs focus:outline-none focus:border-[#174A78] ${
                      lang === 'ar' ? 'pr-8 pl-3' : 'pl-8 pr-3'
                    }`}
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {LAB_CATEGORIES.map((cat) => (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setLabCategory(cat.key)}
                      className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer ${
                        labCategory === cat.key
                          ? 'bg-[#174A78] text-white border-[#174A78]'
                          : 'bg-white text-[#5B6877] border-[#E1E6EC] hover:border-[#174A78]'
                      }`}
                    >
                      {lang === 'ar' ? cat.ar : cat.en}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto p-0.5">
                  {filteredLabs.map((test) => {
                    const checked = labTests.some((l) => l.name.toLowerCase() === test.name.toLowerCase());
                    return (
                      <button
                        key={test.id}
                        type="button"
                        onClick={() => toggleLabFromCatalog(test)}
                        className={`text-left px-3 py-2.5 rounded-md border text-xs cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                          checked
                            ? 'bg-[#EBF2F8] border-[#174A78] text-[#0F2A5C] font-semibold'
                            : 'bg-[#FAFBFD] border-[#E1E6EC] hover:border-[#174A78] text-[#29323D]'
                        }`}
                        dir="ltr"
                      >
                        <div className="min-w-0">
                          <div className="truncate">{test.name}</div>
                          <div className="text-[10px] text-[#5B6877] truncate">
                            {lang === 'ar' ? test.categoryLabelAr : test.categoryLabelEn}
                          </div>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-[3px] border flex items-center justify-center shrink-0 ${
                            checked ? 'bg-[#174A78] border-[#174A78] text-white' : 'border-[#B8C4D2] bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[#E1E6EC]">
                  <input
                    type="text"
                    value={customLabName}
                    onChange={(e) => setCustomLabName(e.target.value)}
                    placeholder={tr(lang, 'تحليل مخصص...', 'Custom test name...')}
                    className="sm:col-span-5 h-9 px-2.5 rounded border border-[#E1E6EC] text-xs"
                  />
                  <input
                    type="text"
                    value={customLabCategory}
                    onChange={(e) => setCustomLabCategory(e.target.value)}
                    placeholder={tr(lang, 'التصنيف', 'Category')}
                    className="sm:col-span-3 h-9 px-2.5 rounded border border-[#E1E6EC] text-xs"
                  />
                  <input
                    type="text"
                    value={customLabNotes}
                    onChange={(e) => setCustomLabNotes(e.target.value)}
                    placeholder={tr(lang, 'ملاحظة', 'Notes')}
                    className="sm:col-span-2 h-9 px-2.5 rounded border border-[#E1E6EC] text-xs"
                  />
                  <button
                    type="button"
                    onClick={addCustomLab}
                    className="sm:col-span-2 h-9 rounded bg-[#174A78] hover:bg-[#123A5E] text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'إضافة', 'Add')}</span>
                  </button>
                </div>

                {labTests.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-[#E1E6EC]">
                    <div className="text-[11px] font-bold text-[#0F2A5C]">
                      {tr(lang, `التحاليل المختارة (${labTests.length})`, `Selected Lab Tests (${labTests.length})`)}
                    </div>
                    {labTests.map((lab, idx) => (
                      <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded border border-[#E1E6EC] bg-[#FAFBFD]">
                        <span className="text-xs font-semibold text-[#0F2A5C] min-w-[140px]" dir="ltr">
                          {lab.name}
                        </span>
                        <input
                          type="text"
                          value={lab.notes || ''}
                          onChange={(e) => updateLab(idx, { notes: e.target.value })}
                          placeholder={tr(lang, 'ملاحظة للمخبر (مثال: صائم)', 'Lab note (e.g. fasting)')}
                          className="flex-1 h-8 px-2 rounded border border-[#E1E6EC] bg-white text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => removeLab(idx)}
                          className="p-1.5 rounded text-[#D9534F] hover:bg-[#FCECEB] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* CARE INSTRUCTIONS */}
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#0F2A5C]">
                  {tr(lang, 'تعليمات وإرشادات للمريض', 'Patient Care Instructions')}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_INSTRUCTIONS.map((ins) => (
                    <button
                      key={ins.labelEn}
                      type="button"
                      onClick={() => setInstructions(lang === 'ar' ? ins.textAr : ins.textEn)}
                      className="px-2 py-1 text-[11px] rounded border border-[#E8D7B2] bg-[#FAF7F0] hover:bg-[#F3E9D2] text-[#8E6F36] cursor-pointer"
                    >
                      {lang === 'ar' ? ins.labelAr : ins.labelEn}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={tr(lang, 'اكتب التعليمات أو اختر قالباً جاهزاً أعلاه...', 'Type care instructions or pick a preset above...')}
                className="w-full p-2.5 rounded-md border border-[#E1E6EC] text-xs leading-relaxed"
              />
            </div>
          </div>

          {/* LIVE MEDICAL LETTERHEAD PREVIEW COLUMN */}
          <div className="xl:col-span-6 xl:sticky xl:top-20 space-y-3">
            <div className="bg-[#0F2A5C] text-white rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold">
                {tr(lang, 'معاينة الترويسة الطبية الرسمية — مباشر', 'Live Medical Letterhead Preview')}
              </div>
              <div className="flex items-center gap-1 bg-white/10 p-0.5 rounded">
                {(['A4', 'A5'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setPaperFormat(fmt)}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded cursor-pointer ${
                      paperFormat === fmt ? 'bg-[#C7A76C] text-[#0F2A5C] font-bold' : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#DFE5EC] p-4 sm:p-5 rounded-lg border border-[#CBD4DF] flex justify-center overflow-x-auto">
              <div
                ref={previewRef}
                className={`bg-white border border-[#CBD4DF] rounded-md shadow-[0_10px_30px_rgba(15,42,92,0.12)] w-full ${
                  paperFormat === 'A5' ? 'max-w-[540px] p-5' : 'max-w-[740px] p-8'
                }`}
              >
                <PrescriptionSheet
                  lang={lang}
                  rxNumber={rxNumber}
                  issueDate={issueDate}
                  doctorName={doctorName}
                  doctorSpecialty={doctorSpecialty}
                  diagnosis={diagnosis}
                  instructions={instructions}
                  patientName={activePatientName}
                  patientCode={activePatientCode}
                  patientPhone={activePatientPhone}
                  patientAge={activePatientAge}
                  patientGender={activePatientGender}
                  medications={visibleMeds}
                  labTests={visibleLabs}
                  clinicSettings={clinicSettings}
                  compact={paperFormat === 'A5'}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= PRINTABLE INFORMED CONSENT FORMS ================= */}
      {subTab === 'consent' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-5 space-y-4">
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#0F2A5C]">
                  {tr(lang, 'اختر نموذج الموافقة الطبية', 'Select Consent Template')}
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {CONSENT_TEMPLATES.map((tpl) => {
                    const active = tpl.id === consentId;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setConsentId(tpl.id)}
                        className={`px-3 py-2.5 rounded-md border text-xs font-semibold text-start cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#0F2A5C] text-white border-[#0F2A5C]'
                            : 'bg-[#FAFBFD] text-[#29323D] border-[#E1E6EC] hover:border-[#174A78]'
                        }`}
                      >
                        {lang === 'ar' ? tpl.titleAr : tpl.titleEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E1E6EC]">{renderPatientPickerBlock()}</div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#E1E6EC]">
                <div>
                  <label className="block text-[11px] text-[#5B6877] mb-1">
                    {tr(lang, 'رقم السن (FDI - اختياري)', 'Tooth No. (FDI)')}
                  </label>
                  <input
                    type="text"
                    value={consentToothRef}
                    onChange={(e) => setConsentToothRef(e.target.value)}
                    placeholder="e.g. 36, 46"
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5B6877] mb-1">
                    {tr(lang, 'التاريخ', 'Date')}
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono"
                    dir="ltr"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#E1E6EC]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#0F2A5C]">
                    {tr(lang, 'بنود الإقرار (قابلة للتعديل)', 'Consent Clauses (Editable)')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setConsentClauses((prev) => [...prev, ''])}
                    className="text-[11px] font-semibold text-[#174A78] hover:underline cursor-pointer"
                  >
                    + {tr(lang, 'إضافة بند', 'Add Clause')}
                  </button>
                </div>
                {consentClauses.map((clause, idx) => (
                  <div key={idx} className="flex gap-1.5 items-start">
                    <textarea
                      rows={2}
                      value={clause}
                      onChange={(e) =>
                        setConsentClauses((prev) => prev.map((c, i) => (i === idx ? e.target.value : c)))
                      }
                      className="flex-1 p-2 rounded border border-[#E1E6EC] text-xs leading-relaxed"
                    />
                    <button
                      type="button"
                      onClick={() => setConsentClauses((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-[#D9534F] hover:bg-[#FCECEB] rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5B6877] mb-1">
                  {tr(lang, 'ملاحظات إضافية (اختياري)', 'Additional Notes (optional)')}
                </label>
                <textarea
                  rows={2}
                  value={consentExtraNotes}
                  onChange={(e) => setConsentExtraNotes(e.target.value)}
                  className="w-full p-2.5 rounded-md border border-[#E1E6EC] text-xs"
                />
              </div>

              {/* In-Person Tablet Signature Pad */}
              <div className="pt-3 border-t border-[#E1E6EC] space-y-3">
                <SignaturePad
                  lang={lang}
                  value={consentSignature}
                  onChange={setConsentSignature}
                />
                <button
                  type="button"
                  disabled={savingConsent}
                  onClick={handleSaveConsent}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-md bg-[#2E9D72] hover:bg-[#258560] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {savingConsent
                      ? tr(lang, 'جاري الحفظ...', 'Saving...')
                      : tr(lang, 'حفظ الموافقة الموقّعة في ملف المريض', 'Save Signed Consent to Patient Dossier')}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="xl:col-span-7 xl:sticky xl:top-20 space-y-3">
            <div className="bg-[#0F2A5C] text-white rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold">
                {tr(lang, 'معاينة نموذج الموافقة الطبية', 'Live Informed Consent Preview')}
              </div>
              <div className="flex items-center gap-1 bg-white/10 p-0.5 rounded">
                {(['A4', 'A5'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setPaperFormat(fmt)}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded cursor-pointer ${
                      paperFormat === fmt ? 'bg-[#C7A76C] text-[#0F2A5C] font-bold' : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#DFE5EC] p-4 sm:p-5 rounded-lg border border-[#CBD4DF] flex justify-center overflow-x-auto">
              <div
                ref={consentPreviewRef}
                className={`bg-white border border-[#CBD4DF] rounded-md shadow-[0_10px_30px_rgba(15,42,92,0.12)] w-full ${
                  paperFormat === 'A5' ? 'max-w-[540px] p-5' : 'max-w-[740px] p-8'
                }`}
              >
                <ConsentSheet
                  lang={lang}
                  title={lang === 'ar' ? activeConsentTemplate.titleAr : activeConsentTemplate.titleEn}
                  procedureLabel={
                    lang === 'ar' ? activeConsentTemplate.procedureLabelAr : activeConsentTemplate.procedureLabelEn
                  }
                  clauses={consentClauses}
                  toothRef={consentToothRef.trim() || undefined}
                  extraNotes={consentExtraNotes.trim() || undefined}
                  issueDate={issueDate}
                  doctorName={doctorName}
                  patientName={activePatientName}
                  patientCode={activePatientCode}
                  patientPhone={activePatientPhone}
                  patientAge={activePatientAge}
                  patientGender={activePatientGender}
                  patientSignatureData={consentSignature || undefined}
                  clinicSettings={clinicSettings}
                  compact={paperFormat === 'A5'}
                />
              </div>
            </div>
          </div>

          {/* Saved Consents Archive */}
          <div className="xl:col-span-12 bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
            <div className="px-4 py-3 border-b border-[#E1E6EC] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F2A5C]">
                {tr(lang, 'أرشيف نماذج الموافقة المحفوظة', 'Saved Consent Forms Archive')} ({savedConsents.length})
              </h3>
            </div>
            {savedConsents.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#5B6877]">
                {tr(lang, 'لا توجد نماذج موافقة محفوظة بعد.', 'No signed consent forms archived yet.')}
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الرقم', 'No')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المريض', 'Patient')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'النموذج', 'Consent Title')}</th>
                    <th className="py-2.5 px-4 text-center">{tr(lang, 'التوقيع', 'Signed')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                    <th className="py-2.5 px-4 text-center">{tr(lang, 'إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {savedConsents.map((cf) => (
                    <tr key={cf.id} className="border-b border-[#F0F2F5] last:border-b-0 hover:bg-[#FAFBFD]">
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#174A78]">{cf.consent_number}</td>
                      <td className="py-2.5 px-4 font-medium">{cf.patient_name}</td>
                      <td className="py-2.5 px-4">{cf.title}{cf.tooth_ref ? ` (FDI ${cf.tooth_ref})` : ''}</td>
                      <td className="py-2.5 px-4 text-center">
                        {cf.patient_signature_data ? (
                          <span className="text-[#227A58] font-semibold">{tr(lang, 'موقّع', 'Signed')}</span>
                        ) : (
                          <span className="text-[#8A97A8]">{tr(lang, 'ورقي', 'Paper')}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#5B6877]">{formatShortDate(cf.issue_date, lang)}</td>
                      <td className="py-2.5 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            let parsedClauses: string[] = [];
                            try {
                              parsedClauses = JSON.parse(cf.clauses_json || '[]');
                            } catch {
                              parsedClauses = [];
                            }
                            onPrint({
                              kind: 'consent',
                              consentNumber: cf.consent_number,
                              title: cf.title,
                              procedureLabel: cf.procedure_label,
                              clauses: parsedClauses,
                              toothRef: cf.tooth_ref || undefined,
                              extraNotes: cf.extra_notes || undefined,
                              issueDate: cf.issue_date,
                              doctorName: cf.doctor_name || DEFAULT_DOCTOR,
                              patientName: cf.patient_name || '',
                              patientCode: cf.patient_code || '',
                              patientPhone: cf.patient_phone || '',
                              patientSignatureData: cf.patient_signature_data || undefined,
                            });
                          }}
                          className="p-1.5 text-[#174A78] hover:bg-[#EAF1F8] rounded cursor-pointer me-1"
                          title={tr(lang, 'طباعة / PDF', 'Print / PDF')}
                        >
                          <Printer className="w-4 h-4 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConsent(cf.id)}
                          className="p-1.5 text-[#8CA0B5] hover:text-[#D9534F] rounded cursor-pointer"
                          title={tr(lang, 'حذف', 'Delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ================= SAVED PRESCRIPTIONS HISTORY ================= */}
      {subTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search
                className={`w-4 h-4 text-[#8A97A8] absolute top-1/2 -translate-y-1/2 ${
                  lang === 'ar' ? 'right-3' : 'left-3'
                }`}
              />
              <input
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder={tr(lang, 'ابحث برقم الوصفة أو اسم المريض أو التشخيص...', 'Search Rx number, patient, or diagnosis...')}
                className={`w-full h-10 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs ${
                  lang === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                }`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { k: 'all', ar: 'الكل', en: 'All' },
                  { k: 'medication', ar: 'أدوية', en: 'Medications' },
                  { k: 'lab', ar: 'تحاليل', en: 'Lab Requests' },
                  { k: 'both', ar: 'أدوية + تحاليل', en: 'Combined' },
                ] as const
              ).map((f) => (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => setHistoryType(f.k)}
                  className={`px-3 py-1.5 text-xs rounded-md border cursor-pointer ${
                    historyType === f.k
                      ? 'bg-[#174A78] text-white border-[#174A78]'
                      : 'bg-white text-[#5B6877] border-[#E1E6EC]'
                  }`}
                >
                  {lang === 'ar' ? f.ar : f.en}
                </button>
              ))}
              <span className="text-xs text-[#5B6877] tabular-nums ms-2">
                {historyTotal.toLocaleString()} {tr(lang, 'وصفة', 'records')}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                  <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الرقم', 'Rx No.')}</th>
                  <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المريض', 'Patient')}</th>
                  <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'النوع', 'Type')}</th>
                  <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التشخيص', 'Diagnosis')}</th>
                  <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                  <th className="py-3 px-4 text-center">{tr(lang, 'إجراءات', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {historyLoading ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[#5B6877]">
                      {tr(lang, 'جاري تحميل الوصفات...', 'Loading prescriptions...')}
                    </td>
                  </tr>
                ) : historyItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[#5B6877]">
                      {tr(lang, 'لا توجد وصفات محفوظة مطابقة.', 'No saved prescriptions found.')}
                    </td>
                  </tr>
                ) : (
                  historyItems.map((rx) => {
                    const meds = safeParseJson<PrescriptionMedication[]>(rx.medications_json, []);
                    const labs = safeParseJson<PrescriptionLabTest[]>(rx.lab_tests_json, []);
                    const rowWa = rx.patient_phone
                      ? buildWhatsAppUrl(
                          rx.patient_phone,
                          buildPrescriptionWhatsAppText({
                            lang,
                            doctorName: rx.doctor_name || DEFAULT_DOCTOR,
                            patientName: rx.patient_name || '',
                            rxNumber: rx.rx_number,
                            medications: meds,
                            labTests: labs,
                            instructions: rx.instructions,
                          }),
                        )
                      : null;
                    return (
                      <tr key={rx.id} className="border-b border-[#F0F2F5] last:border-b-0 hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4 font-mono font-semibold text-[#174A78] tabular-nums" dir="ltr">
                          {rx.rx_number}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0F2A5C]">{rx.patient_name || '—'}</div>
                          <div className="font-mono text-[11px] text-[#5B6877]">{rx.patient_code || ''}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#29323D]">{typeLabel(rx.rx_type)}</div>
                          <div className="text-[11px] text-[#5B6877] tabular-nums">
                            {meds.length > 0 ? `${meds.length} Rx` : ''}
                            {meds.length > 0 && labs.length > 0 ? ' · ' : ''}
                            {labs.length > 0 ? `${labs.length} Lab` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[#5B6877] max-w-[240px] truncate">{rx.diagnosis || '—'}</td>
                        <td className="py-3 px-4 text-[#5B6877] tabular-nums">{formatShortDate(rx.issue_date, lang)}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => loadIntoGenerator(rx)}
                              className="px-2.5 py-1.5 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] text-[#174A78] font-medium cursor-pointer"
                            >
                              {tr(lang, 'تعديل / إعادة', 'Load')}
                            </button>
                            {rowWa && (
                              <a
                                href={rowWa}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded text-[#1B6E4E] hover:bg-[#E1F5EC]"
                                title={tr(lang, 'إرسال واتساب', 'Send via WhatsApp')}
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onPrint({
                                  kind: 'prescription',
                                  prescription: rx,
                                  patientName: rx.patient_name || '',
                                  patientCode: rx.patient_code || '',
                                  patientPhone: rx.patient_phone || '',
                                  patientAge: rx.patient_birth_date ? calculateAge(rx.patient_birth_date) : null,
                                  patientGender: rx.patient_gender,
                                })
                              }
                              className="p-1.5 rounded bg-[#0F2A5C] text-[#F3DFB5] hover:bg-[#174A78] cursor-pointer"
                              title={tr(lang, 'طباعة / PDF', 'Print / PDF')}
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(rx)}
                              className="p-1.5 rounded text-[#D9534F] hover:bg-[#FCECEB] cursor-pointer"
                              title={tr(lang, 'حذف', 'Delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {historyTotal > historyItems.length && (
              <div className="px-4 py-2.5 border-t border-[#E1E6EC] bg-[#FAFBFD] text-xs text-[#5B6877] tabular-nums">
                {tr(
                  lang,
                  `عرض أحدث ${historyItems.length.toLocaleString()} من أصل ${historyTotal.toLocaleString()} وصفة.`,
                  `Showing latest ${historyItems.length.toLocaleString()} of ${historyTotal.toLocaleString()} prescriptions.`,
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        lang={lang}
        title={tr(lang, 'حذف الوصفة الطبية؟', 'Delete prescription?')}
        description={tr(
          lang,
          `سيتم حذف الوصفة ${deleteTarget?.rx_number || ''} نهائياً.`,
          `This will permanently delete prescription ${deleteTarget?.rx_number || ''}.`,
        )}
        confirmLabel={tr(lang, 'حذف', 'Delete')}
        danger
        onConfirm={confirmDeletePrescription}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
