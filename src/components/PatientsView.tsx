import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  Camera,
  Columns2,
  FileImage,
  FileText,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { APPT_STATUS_META, LAB_STATUS_META, calculateAge, formatMoney, formatShortDate, tr } from '../lib/i18n';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import type {
  Appointment,
  Attachment,
  ConsentFormRecord,
  Invoice,
  LabOrder,
  Lang,
  MedicalHistory,
  Patient,
  Payment,
  Prescription,
  PrescriptionLabTest,
  PrescriptionMedication,
  PrintDocPayload,
  Treatment,
  TreatmentPlan,
  VisitClassification,
} from '../types';
import type { FieldPresetsMap } from '../../shared/presets';
import { ConfirmModal } from './ConfirmModal';
import { MedicalImagingViewer } from './MedicalImagingViewer';
import { OdontogramView } from './OdontogramView';
import PresetChips from './PresetChips';

interface PatientDossier {
  patient: Patient;
  medicalHistory: MedicalHistory | null;
  appointments: Appointment[];
  treatments: Treatment[];
  plans: TreatmentPlan[];
  invoices: Invoice[];
  payments: Payment[];
  attachments: Attachment[];
  prescriptions: Prescription[];
  consents?: ConsentFormRecord[];
  labOrders?: LabOrder[];
  visitClassification?: VisitClassification;
}

interface PatientsViewProps {
  lang: Lang;
  selectedPatientId: string | null;
  clinicSettings?: Record<string, string>;
  presets?: FieldPresetsMap;
  onSelectPatient: (id: string | null) => void;
  onPatientsChanged: () => void;
  onPrint: (doc: PrintDocPayload) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type DossierTab = 'info' | 'medical' | 'visits' | 'chart' | 'treatments' | 'imaging' | 'rx' | 'finance';

export function PatientsView({
  lang,
  selectedPatientId,
  clinicSettings,
  presets,
  onSelectPatient,
  onPatientsChanged,
  onPrint,
  onNotify,
}: PatientsViewProps) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 100;
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [dossier, setDossier] = useState<PatientDossier | null>(null);
  const [tab, setTab] = useState<DossierTab>('info');

  // Create / edit patient modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    gender: 'female' as 'female' | 'male',
    birthDate: '1992-01-01',
    phone: '',
    address: '',
    notes: '',
    allergies: '',
    medications: '',
    chronicDiseases: '',
    bloodGroup: '',
  });

  // Medical history form
  const [mhForm, setMhForm] = useState({
    allergies: '',
    medications: '',
    chronicDiseases: '',
    bloodGroup: '',
    smoking: false,
    pregnant: false,
    medicalNotes: '',
  });

  // Imaging modal / viewer
  const [viewerItem, setViewerItem] = useState<Attachment | null>(null);
  const [compareItem, setCompareItem] = useState<Attachment | null>(null);
  const [imgFormOpen, setImgFormOpen] = useState(false);
  const [imgFilter, setImgFilter] = useState<string>('all');
  const [imgDragOver, setImgDragOver] = useState(false);
  const [infoDragOver, setInfoDragOver] = useState(false);
  const [imgUploading, setImgUploading] = useState(false);
  const [imgUploadProgress, setImgUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const quickFileInputRef = useRef<HTMLInputElement>(null);
  const [imgQueue, setImgQueue] = useState<
    Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number; url: string; title: string }>
  >([]);
  const [imgForm, setImgForm] = useState({
    category: 'panoramic' as Attachment['category'],
    takenDate: new Date().toISOString().slice(0, 10),
    fdiNumber: '',
    notes: '',
  });

  // Prescription modal
  const [rxOpen, setRxOpen] = useState(false);
  const [rxPrintAfterSave, setRxPrintAfterSave] = useState(false);
  const [rxForm, setRxForm] = useState({
    rxType: 'medication' as 'medication' | 'lab' | 'both',
    doctorName: 'Dr. Maysam Alhaj Hamdo',
    diagnosis: '',
    instructions: '',
    issueDate: new Date().toISOString().slice(0, 10),
    medications: [{ name: '', dose: '', duration: '', notes: '' }] as PrescriptionMedication[],
    labTests: [] as PrescriptionLabTest[],
  });

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'patient' | 'attachment' | 'prescription'; id: string; label: string } | null>(null);

  const loadList = async (query = search, targetPage = page) => {
    setLoading(true);
    try {
      const offset = targetPage * pageSize;
      const res = await apiFetch<{ total: number; patients: Patient[] }>(
        `/api/patients?q=${encodeURIComponent(query)}&limit=${pageSize}&offset=${offset}`,
      );
      setPatients(res.patients);
      setTotal(res.total);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadDossier = async (id: string) => {
    try {
      const res = await apiFetch<PatientDossier>(`/api/patients/${id}`);
      setDossier(res);
      if (res.medicalHistory) {
        setMhForm({
          allergies: res.medicalHistory.allergies || '',
          medications: res.medicalHistory.medications || '',
          chronicDiseases: res.medicalHistory.chronic_diseases || '',
          bloodGroup: res.medicalHistory.blood_group || '',
          smoking: Boolean(res.medicalHistory.smoking),
          pregnant: Boolean(res.medicalHistory.pregnant),
          medicalNotes: res.medicalHistory.medical_notes || '',
        });
      }
    } catch (err) {
      onNotify((err as Error).message, 'error');
      onSelectPatient(null);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      setPage(0);
      loadList(search, 0);
    }, 200);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (selectedPatientId) {
      loadDossier(selectedPatientId);
      setTab('info');
    } else {
      setDossier(null);
    }
  }, [selectedPatientId]);

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      fullName: '',
      gender: 'female',
      birthDate: '1995-01-01',
      phone: '',
      address: '',
      notes: '',
      allergies: '',
      medications: '',
      chronicDiseases: '',
      bloodGroup: '',
    });
    setFormOpen(true);
  };

  const openEditModal = (p: Patient) => {
    setEditing(p);
    setForm({
      fullName: p.full_name,
      gender: p.gender,
      birthDate: p.birth_date,
      phone: p.phone,
      address: p.address,
      notes: p.notes,
      allergies: '',
      medications: '',
      chronicDiseases: '',
      bloodGroup: '',
    });
    setFormOpen(true);
  };

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/patients/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: form.fullName,
            gender: form.gender,
            birthDate: form.birthDate,
            phone: form.phone,
            address: form.address,
            notes: form.notes,
          }),
        });
        onNotify(tr(lang, 'تم تحديث بيانات المريض بنجاح.', 'Patient updated successfully.'));
        if (selectedPatientId === editing.id) loadDossier(editing.id);
      } else {
        const res = await apiFetch<{ id: string }>('/api/patients', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        onNotify(tr(lang, 'تم إضافة ملف المريض الجديد.', 'New patient created.'));
        onSelectPatient(res.id);
      }
      setFormOpen(false);
      loadList();
      onPatientsChanged();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleSaveMedicalHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossier) return;
    try {
      await apiFetch(`/api/patients/${dossier.patient.id}/medical-history`, {
        method: 'PUT',
        body: JSON.stringify(mhForm),
      });
      loadDossier(dossier.patient.id);
      onNotify(tr(lang, 'تم حفظ التاريخ الطبي.', 'Medical history saved.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!dossier) return;
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onNotify(tr(lang, 'حجم الصورة يجب ألا يتجاوز 4 ميجابايت.', 'Image must be under 4 MB.'), 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await apiFetch(`/api/patients/${dossier.patient.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: dossier.patient.full_name,
            gender: dossier.patient.gender,
            birthDate: dossier.patient.birth_date,
            phone: dossier.patient.phone,
            address: dossier.patient.address,
            notes: dossier.patient.notes,
            avatarUrl: String(reader.result),
          }),
        });
        loadDossier(dossier.patient.id);
        onNotify(tr(lang, 'تم تحديث صورة المريض.', 'Patient photo updated.'));
      } catch (err) {
        onNotify((err as Error).message, 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const ALLOWED_IMAGING_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);
  const MAX_IMAGING_BYTES = 12 * 1024 * 1024;

  const formatFileSize = (bytes: number) => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  const inferImagingMime = (file: File): string => {
    if (ALLOWED_IMAGING_MIME.has(file.type)) return file.type;
    const ext = file.name.toLowerCase().split('.').pop() || '';
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'gif') return 'image/gif';
    if (ext === 'pdf') return 'application/pdf';
    return '';
  };

  const stageImagingFiles = async (fileList: FileList | File[], openModal = true) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const accepted: Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number; url: string; title: string }> = [];
    const rejectedMessages: string[] = [];

    for (const file of files) {
      const mimeType = inferImagingMime(file);
      if (!mimeType || !ALLOWED_IMAGING_MIME.has(mimeType)) {
        rejectedMessages.push(
          tr(
            lang,
            `${file.name}: صيغة غير مدعومة (المسموح: JPG, PNG, WEBP, GIF, PDF فقط).`,
            `${file.name}: unsupported format (allowed: JPG, PNG, WEBP, GIF, PDF only).`,
          ),
        );
        continue;
      }
      if (file.size > MAX_IMAGING_BYTES) {
        rejectedMessages.push(
          tr(
            lang,
            `${file.name}: يتجاوز الحد الأقصى المسموح به (12 ميجابايت).`,
            `${file.name}: exceeds the 12 MB limit.`,
          ),
        );
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Read failed'));
        reader.readAsDataURL(file);
      });
      if (!dataUrl) continue;
      accepted.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        fileName: file.name,
        mimeType,
        sizeBytes: file.size,
        url: dataUrl,
        title: file.name.replace(/\.[^.]+$/, ''),
      });
    }

    if (rejectedMessages.length > 0) {
      onNotify(rejectedMessages[0], 'error');
    }
    if (accepted.length > 0) {
      setImgQueue((prev) => [...prev, ...accepted]);
      if (accepted.every((a) => a.mimeType === 'application/pdf')) {
        setImgForm((f) => ({ ...f, category: 'pdf' }));
      }
      if (openModal) setImgFormOpen(true);
    }
  };

  const handleAttachmentFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void stageImagingFiles(e.target.files, true);
    }
    e.target.value = '';
  };

  const resetImagingModal = () => {
    setImgFormOpen(false);
    setImgQueue([]);
    setImgUploadProgress(null);
    setImgForm({
      category: 'panoramic',
      takenDate: new Date().toISOString().slice(0, 10),
      fdiNumber: '',
      notes: '',
    });
  };

  const handleSaveAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossier || imgQueue.length === 0 || imgUploading) return;
    setImgUploading(true);
    setImgUploadProgress({ done: 0, total: imgQueue.length });
    let successCount = 0;
    const failedNames: string[] = [];

    try {
      for (let i = 0; i < imgQueue.length; i += 1) {
        const item = imgQueue[i];
        const categoryToUse = item.mimeType === 'application/pdf' ? 'pdf' : imgForm.category;
        try {
          await apiFetch(`/api/patients/${dossier.patient.id}/attachments`, {
            method: 'POST',
            body: JSON.stringify({
              category: categoryToUse,
              title: item.title.trim() || item.fileName.replace(/\.[^.]+$/, ''),
              fileName: item.fileName,
              mimeType: item.mimeType,
              url: item.url,
              fdiNumber: imgForm.fdiNumber ? Number(imgForm.fdiNumber) : null,
              takenDate: imgForm.takenDate,
              notes: imgForm.notes,
            }),
          });
          successCount += 1;
        } catch {
          failedNames.push(item.fileName);
        }
        setImgUploadProgress({ done: i + 1, total: imgQueue.length });
      }

      loadDossier(dossier.patient.id);
      if (failedNames.length === 0) {
        resetImagingModal();
        onNotify(
          successCount === 1
            ? tr(lang, 'تم رفع الصورة / الأشعة إلى ملف المريض بنجاح.', 'Radiograph uploaded to patient profile.')
            : tr(lang, `تم رفع ${successCount} ملفات شعاعية بنجاح.`, `${successCount} imaging files uploaded.`),
        );
      } else {
        setImgQueue((prev) => prev.filter((q) => failedNames.includes(q.fileName)));
        onNotify(
          tr(
            lang,
            `تم رفع ${successCount} وتعذر رفع: ${failedNames.join('، ')}`,
            `Uploaded ${successCount}; failed: ${failedNames.join(', ')}`,
          ),
          'error',
        );
      }
    } finally {
      setImgUploading(false);
    }
  };

  const DENTAL_LAB_PRESETS: Array<{ name: string; category: string }> = [
    { name: 'CBC (Complete Blood Count)', category: tr(lang, 'دم وتخثر', 'Hematology') },
    { name: 'PT / INR', category: tr(lang, 'تخثر الدم', 'Coagulation') },
    { name: 'PTT', category: tr(lang, 'تخثر الدم', 'Coagulation') },
    { name: 'HbA1c', category: tr(lang, 'السكر', 'Glycemic') },
    { name: 'FBS (Fasting Blood Sugar)', category: tr(lang, 'السكر', 'Glycemic') },
    { name: 'Vitamin D (25-OH)', category: tr(lang, 'فيتامينات وعظام', 'Bone / Vit') },
    { name: 'Serum Calcium', category: tr(lang, 'فيتامينات وعظام', 'Bone / Vit') },
    { name: 'TSH', category: tr(lang, 'هرمونات', 'Endocrine') },
    { name: 'CRP', category: tr(lang, 'التهابات', 'Inflammation') },
    { name: 'ESR', category: tr(lang, 'التهابات', 'Inflammation') },
    { name: 'HBsAg', category: tr(lang, 'فيروسات', 'Serology') },
    { name: 'Anti-HCV', category: tr(lang, 'فيروسات', 'Serology') },
    { name: 'HIV 1 & 2', category: tr(lang, 'فيروسات', 'Serology') },
    { name: 'Serum Ferritin', category: tr(lang, 'دم', 'Hematology') },
    { name: 'Vitamin B12', category: tr(lang, 'فيتامينات', 'Vitamins') },
    { name: 'Urea & Creatinine', category: tr(lang, 'وظائف الكلى', 'Renal') },
    { name: 'CBCT / Panoramic X-Ray', category: tr(lang, 'أشعة', 'Imaging') },
  ];

  const resetRxForm = (type: 'medication' | 'lab' | 'both' = 'medication') => {
    setRxForm({
      rxType: type,
      doctorName: 'Dr. Maysam Alhaj Hamdo',
      diagnosis: '',
      instructions: '',
      issueDate: new Date().toISOString().slice(0, 10),
      medications: type === 'lab' ? [] : [{ name: '', dose: '', duration: '', notes: '' }],
      labTests: type === 'medication' ? [] : [],
    });
  };

  const handleSaveRx = async (e: React.FormEvent, shouldPrint = rxPrintAfterSave) => {
    e.preventDefault();
    if (!dossier) return;
    const includeMeds = rxForm.rxType === 'medication' || rxForm.rxType === 'both';
    const includeLabs = rxForm.rxType === 'lab' || rxForm.rxType === 'both';
    const validMeds = includeMeds
      ? rxForm.medications.filter((m) => m.name.trim() && m.dose.trim() && m.duration.trim())
      : [];
    const validLabs = includeLabs ? rxForm.labTests.filter((l) => l.name.trim()) : [];

    if (includeMeds && rxForm.rxType === 'medication' && validMeds.length === 0) {
      onNotify(tr(lang, 'أضف دواءً واحداً على الأقل مع الجرعة والمدة.', 'Add at least one medication with dose and duration.'), 'error');
      return;
    }
    if (includeLabs && rxForm.rxType === 'lab' && validLabs.length === 0) {
      onNotify(tr(lang, 'أضف تحليلاً مخبرياً واحداً على الأقل.', 'Add at least one lab test.'), 'error');
      return;
    }
    if (validMeds.length === 0 && validLabs.length === 0) {
      onNotify(tr(lang, 'أضف دواءً أو تحليلاً واحداً على الأقل.', 'Add at least one medication or lab test.'), 'error');
      return;
    }
    try {
      const created = await apiFetch<Prescription>('/api/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patientId: dossier.patient.id,
          rxType: rxForm.rxType,
          doctorName: rxForm.doctorName.trim() || 'Dr. Maysam Alhaj Hamdo',
          diagnosis: rxForm.diagnosis,
          instructions: rxForm.instructions,
          issueDate: rxForm.issueDate,
          medications: validMeds,
          labTests: validLabs,
        }),
      });
      const patientSnapshot = dossier.patient;
      setRxOpen(false);
      setRxPrintAfterSave(false);
      resetRxForm('medication');
      await loadDossier(patientSnapshot.id);
      onNotify(tr(lang, 'تم إصدار الوصفة الطبية بنجاح.', 'Prescription created successfully.'));
      if (shouldPrint) {
        onPrint({
          kind: 'prescription',
          prescription: created,
          patientName: patientSnapshot.full_name,
          patientCode: patientSnapshot.patient_code,
          patientPhone: patientSnapshot.phone,
          patientAge: calculateAge(patientSnapshot.birth_date),
          patientGender: patientSnapshot.gender,
        });
      }
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'patient') {
        await apiFetch(`/api/patients/${deleteTarget.id}`, { method: 'DELETE' });
        onSelectPatient(null);
        loadList();
        onPatientsChanged();
        onNotify(tr(lang, 'تم حذف ملف المريض.', 'Patient deleted.'));
      } else if (deleteTarget.kind === 'prescription' && dossier) {
        await apiFetch(`/api/prescriptions/${deleteTarget.id}`, { method: 'DELETE' });
        loadDossier(dossier.patient.id);
        onNotify(tr(lang, 'تم حذف الوصفة الطبية.', 'Prescription deleted.'));
      } else if (dossier) {
        await apiFetch(`/api/attachments/${deleteTarget.id}`, { method: 'DELETE' });
        loadDossier(dossier.patient.id);
        onNotify(tr(lang, 'تم حذف المرفق.', 'Attachment deleted.'));
      }
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  // ================= DOSSIER VIEW =================
  if (selectedPatientId && dossier) {
    const p = dossier.patient;
    const age = calculateAge(p.birth_date);
    const totalBilled = dossier.invoices.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + i.total, 0);
    const totalPaid = dossier.invoices.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + i.paid_amount, 0);
    const totalDue = Math.max(0, totalBilled - totalPaid);
    const beforeImg = dossier.attachments.find((a) => a.category === 'before');
    const afterImg = dossier.attachments.find((a) => a.category === 'after');
    const panImg = dossier.attachments.find((a) => a.category === 'panoramic');

    const tabs: Array<{ key: DossierTab; ar: string; en: string }> = [
      { key: 'info', ar: 'المعلومات الشخصية', en: 'Profile' },
      { key: 'medical', ar: 'التاريخ الطبي', en: 'Medical History' },
      { key: 'visits', ar: 'الزيارات', en: 'Visits' },
      { key: 'chart', ar: 'المخطط السني', en: 'Dental Chart' },
      { key: 'treatments', ar: 'العلاجات والخطط', en: 'Treatments' },
      { key: 'imaging', ar: 'الصور والأشعة', en: 'Imaging' },
      { key: 'rx', ar: 'الوصفات الطبية', en: 'Prescriptions' },
      { key: 'finance', ar: 'الحساب والديون', en: 'Billing' },
    ];

    return (
      <div className="space-y-4">
        {/* Back + Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onSelectPatient(null)}
              className="p-2 rounded-md border border-[#E1E6EC] hover:bg-[#F3F5F7] text-[#174A78] cursor-pointer"
              title={tr(lang, 'العودة للقائمة', 'Back to list')}
            >
              {lang === 'ar' ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            </button>
            <div className="relative w-12 h-12 rounded-lg bg-[#EAF1F8] overflow-hidden shrink-0 flex items-center justify-center text-[#174A78] font-bold text-lg border border-[#D8E3EE]">
              {p.avatar_url ? (
                <img src={p.avatar_url} alt={p.full_name} className="w-full h-full object-cover" />
              ) : (
                p.full_name.charAt(0)
              )}
              <label
                className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 flex items-center justify-center cursor-pointer transition-opacity text-white"
                title={tr(lang, 'تغيير الصورة', 'Change photo')}
              >
                <Camera className="w-4 h-4" />
                <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
              </label>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-[#0F2A5C] truncate">{p.full_name}</h2>
                <span className="text-xs font-mono text-[#5B6877]">{p.patient_code}</span>
              </div>
              <div className="text-xs text-[#5B6877] flex items-center gap-2 flex-wrap mt-0.5">
                <span>{p.gender === 'female' ? tr(lang, 'أنثى', 'Female') : tr(lang, 'ذكر', 'Male')}</span>
                {age !== null && (
                  <>
                    <span>·</span>
                    <span>{age} {tr(lang, 'سنة', 'yrs')}</span>
                  </>
                )}
                <span>·</span>
                <span dir="ltr" className="font-mono">{p.phone}</span>
                {dossier.medicalHistory?.allergies && dossier.medicalHistory.allergies !== 'لا يوجد' && (
                  <>
                    <span>·</span>
                    <span className="text-[#D9534F] font-medium">
                      {tr(lang, 'حساسية:', 'Allergy:')} {dossier.medicalHistory.allergies}
                    </span>
                  </>
                )}
                {dossier.visitClassification && (
                  <>
                    <span>·</span>
                    <span className="text-[#174A78] font-medium tabular-nums">
                      {lang === 'ar' ? dossier.visitClassification.labelAr : dossier.visitClassification.labelEn}{' '}
                      ({formatMoney(dossier.visitClassification.suggestedPriceUsd, 'USD')})
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={quickFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
              multiple
              className="hidden"
              onChange={handleAttachmentFile}
            />
            <button
              type="button"
              onClick={() => quickFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#174A78] hover:bg-[#123A5E] rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{tr(lang, 'رفع أشعة', 'Upload X-Ray')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetRxForm('medication');
                setRxOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F2A5C] bg-[#FBF5E8] border border-[#E8D7B2] hover:bg-[#F4EAD2] rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-[#8E6F36]" />
              <span>{tr(lang, 'وصفة طبية / تحاليل', 'Rx / Lab Order')}</span>
            </button>
            {(() => {
              const waUrl = p.phone
                ? buildWhatsAppUrl(
                    p.phone,
                    lang === 'ar'
                      ? `مرحباً ${p.full_name}، تحية طيبة من عيادة د. ميسم لطب وتجميل الأسنان.`
                      : `Hello ${p.full_name}, warm greetings from DR MAYSAM Dental Clinic.`,
                  )
                : null;
              return waUrl ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#227A58] bg-[#EAF7F2] border border-[#BFE6D7] hover:bg-[#DCF1E8] rounded-md whitespace-nowrap shrink-0"
                  title={tr(lang, 'مراسلة المريض عبر واتساب', 'Message patient on WhatsApp')}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'واتساب', 'WhatsApp')}</span>
                </a>
              ) : null;
            })()}
            <button
              type="button"
              onClick={() => openEditModal(p)}
              className="px-3.5 py-2 text-xs font-medium text-[#174A78] bg-[#EAF1F8] hover:bg-[#DCE8F4] rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              {tr(lang, 'تعديل البيانات', 'Edit Profile')}
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget({ kind: 'patient', id: p.id, label: p.full_name })}
              className="p-2 text-[#D9534F] hover:bg-[#FCECEB] rounded-md cursor-pointer"
              title={tr(lang, 'حذف الملف', 'Delete patient')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-1.5 flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === t.key ? 'bg-[#174A78] text-white' : 'text-[#5B6877] hover:bg-[#F3F5F7]'
              }`}
            >
              {t[lang]}
            </button>
          ))}
        </div>

        {/* Tab Bodies */}
        {tab === 'info' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-3 text-sm">
              <h3 className="font-semibold text-[#0F2A5C] pb-2 border-b border-[#E1E6EC]">
                {tr(lang, 'معلومات المريض', 'Personal Information')}
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><span className="text-[#5B6877]">{tr(lang, 'رقم الملف', 'Patient Code')}</span><div className="font-mono font-semibold mt-0.5">{p.patient_code}</div></div>
                <div><span className="text-[#5B6877]">{tr(lang, 'تاريخ الميلاد', 'Birth Date')}</span><div className="font-mono mt-0.5">{p.birth_date}</div></div>
                <div><span className="text-[#5B6877]">{tr(lang, 'الهاتف', 'Phone')}</span><div className="font-mono mt-0.5" dir="ltr">{p.phone}</div></div>
                <div><span className="text-[#5B6877]">{tr(lang, 'فصيلة الدم', 'Blood Group')}</span><div className="font-mono mt-0.5">{dossier.medicalHistory?.blood_group || '—'}</div></div>
                <div className="col-span-2"><span className="text-[#5B6877]">{tr(lang, 'العنوان', 'Address')}</span><div className="mt-0.5">{p.address || '—'}</div></div>
                <div className="col-span-2"><span className="text-[#5B6877]">{tr(lang, 'ملاحظات عامة', 'Notes')}</span><div className="mt-0.5 text-[#5B6877]">{p.notes || '—'}</div></div>
              </div>
              <div className="pt-3 border-t border-[#E1E6EC] grid grid-cols-3 gap-3 text-center">
                <div className="p-2.5 bg-[#F8FAFC] rounded-md">
                  <div className="text-[11px] text-[#5B6877]">{tr(lang, 'إجمالي الفواتير', 'Billed')}</div>
                  <div className="font-mono font-bold text-[#174A78] mt-0.5 tabular-nums">{formatMoney(totalBilled, 'USD')}</div>
                </div>
                <div className="p-2.5 bg-[#F8FAFC] rounded-md">
                  <div className="text-[11px] text-[#5B6877]">{tr(lang, 'المدفوع', 'Paid')}</div>
                  <div className="font-mono font-bold text-[#2E9D72] mt-0.5 tabular-nums">{formatMoney(totalPaid, 'USD')}</div>
                </div>
                <div className="p-2.5 bg-[#F8FAFC] rounded-md">
                  <div className="text-[11px] text-[#5B6877]">{tr(lang, 'الرصيد المتبقي', 'Balance Due')}</div>
                  <div className="font-mono font-bold text-[#D9534F] mt-0.5 tabular-nums">{formatMoney(totalDue, 'USD')}</div>
                </div>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setInfoDragOver(true);
              }}
              onDragLeave={() => setInfoDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setInfoDragOver(false);
                if (e.dataTransfer.files?.length) {
                  void stageImagingFiles(e.dataTransfer.files, true);
                }
              }}
              className={`lg:col-span-6 bg-white rounded-lg border p-5 flex flex-col gap-3 transition-colors ${
                infoDragOver ? 'border-[#174A78] bg-[#F2F7FC]' : 'border-[#E1E6EC]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-sm text-[#0F2A5C]">
                  {tr(lang, 'الصور الشعاعية والأشعة', 'Radiographs & Imaging')}
                </h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => quickFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#174A78] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'رفع من الجهاز', 'Upload')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('imaging')}
                    className="text-xs text-[#5B6877] hover:text-[#174A78] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {tr(lang, 'المعرض الكامل', 'Full Gallery')} ({dossier.attachments.length})
                  </button>
                </div>
              </div>
              {panImg || dossier.attachments[0] ? (
                <div className="relative flex-1 min-h-[200px] bg-[#0B1726] rounded-lg overflow-hidden group">
                  <button
                    type="button"
                    onClick={() => {
                      setCompareItem(null);
                      setViewerItem(panImg || dossier.attachments[0]);
                    }}
                    className="w-full h-full min-h-[200px] flex items-center justify-center cursor-pointer"
                  >
                    {(panImg || dossier.attachments[0]).mime_type === 'application/pdf' ? (
                      <div className="text-center text-white/80 space-y-2 p-4">
                        <FileText className="w-10 h-10 mx-auto" />
                        <div className="text-xs">{(panImg || dossier.attachments[0]).title}</div>
                      </div>
                    ) : (
                      <img
                        src={(panImg || dossier.attachments[0]).url}
                        alt={(panImg || dossier.attachments[0]).title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full max-h-[260px] object-contain group-hover:scale-[1.02] transition-transform"
                      />
                    )}
                  </button>
                  {infoDragOver && (
                    <div className="absolute inset-0 bg-[#174A78]/85 flex flex-col items-center justify-center text-white text-xs font-medium gap-1.5 pointer-events-none">
                      <Upload className="w-6 h-6" />
                      <span>{tr(lang, 'أفلت الصور الشعاعية هنا للرفع', 'Drop radiographs here to upload')}</span>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => quickFileInputRef.current?.click()}
                  className="flex-1 min-h-[200px] flex flex-col items-center justify-center gap-2 border border-dashed border-[#BFCBD8] hover:border-[#174A78] hover:bg-[#F8FAFD] rounded-lg p-5 text-center cursor-pointer transition-colors"
                >
                  <FileImage className="w-8 h-8 text-[#8CA0B5]" />
                  <div className="text-xs font-medium text-[#174A78]">
                    {tr(lang, 'اسحب وأفلت صور الأشعة هنا أو انقر للرفع من الكمبيوتر', 'Drag & drop radiographs here or click to upload')}
                  </div>
                  <div className="text-[11px] text-[#6B7A8C]">
                    {tr(lang, 'JPG · PNG · WEBP · GIF · PDF — حتى 12 ميجابايت للملف', 'JPG · PNG · WEBP · GIF · PDF — up to 12 MB each')}
                  </div>
                </button>
              )}
              {(panImg || dossier.attachments[0]) && (
                <div className="text-[11px] text-[#5B6877] flex items-center justify-between gap-2 pt-1">
                  <span className="truncate">
                    {(panImg || dossier.attachments[0]).title} · <span className="tabular-nums">{(panImg || dossier.attachments[0]).taken_date}</span>
                  </span>
                  <span className="text-[#6B7A8C] shrink-0">
                    {tr(lang, 'يمكنك إفلات ملفات جديدة هنا', 'Drop new files here')}
                  </span>
                </div>
              )}
            </div>

            {dossier.consents && dossier.consents.length > 0 && (
              <div className="lg:col-span-6 bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-3">
                <h3 className="font-semibold text-sm text-[#0F2A5C] pb-2 border-b border-[#E1E6EC]">
                  {tr(lang, 'نماذج الموافقة الموقعة', 'Signed Consent Forms')} ({dossier.consents.length})
                </h3>
                <div className="divide-y divide-[#F0F2F5] max-h-56 overflow-y-auto">
                  {dossier.consents.map((c) => {
                    let clauses: string[] = [];
                    try {
                      const parsed = JSON.parse(c.clauses_json);
                      if (Array.isArray(parsed)) clauses = parsed.map(String);
                    } catch {
                      clauses = [];
                    }
                    return (
                      <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-[#29323D] truncate">{c.procedure_label || c.title}</div>
                          <div className="text-[11px] text-[#5B6877] font-mono tabular-nums">
                            {c.consent_number} · {c.issue_date} · {c.doctor_name}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onPrint({
                              kind: 'consent',
                              consentNumber: c.consent_number,
                              title: c.title,
                              procedureLabel: c.procedure_label,
                              clauses,
                              toothRef: c.tooth_ref,
                              extraNotes: c.extra_notes,
                              issueDate: c.issue_date,
                              doctorName: c.doctor_name,
                              patientName: p.full_name,
                              patientCode: p.patient_code,
                              patientPhone: p.phone,
                              patientSignatureData: c.patient_signature_data,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E1E6EC] hover:bg-[#F3F5F7] text-[#174A78] text-[11px] font-medium cursor-pointer shrink-0"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'طباعة', 'Print')}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {dossier.labOrders && dossier.labOrders.length > 0 && (
              <div className="lg:col-span-6 bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-3">
                <h3 className="font-semibold text-sm text-[#0F2A5C] pb-2 border-b border-[#E1E6EC]">
                  {tr(lang, 'طلبات مختبر الأسنان', 'Dental Lab Orders')} ({dossier.labOrders.length})
                </h3>
                <div className="divide-y divide-[#F0F2F5] max-h-56 overflow-y-auto">
                  {dossier.labOrders.map((lo) => {
                    const meta = LAB_STATUS_META[lo.status];
                    return (
                      <div key={lo.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-[#29323D] truncate">
                            {lo.work_type} {lo.tooth_fdi ? `(#${lo.tooth_fdi})` : ''} {lo.shade ? `· ${lo.shade}` : ''}
                          </div>
                          <div className="text-[11px] text-[#5B6877] tabular-nums">
                            {lo.lab_order_number} · {lo.lab_name} · {tr(lang, 'الاستحقاق:', 'Due:')} {lo.due_date || '—'}
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className={`text-[11px] font-medium ${meta?.color || 'text-[#5B6877]'}`}>
                            {meta ? meta[lang] : lo.status}
                          </div>
                          <div className="font-mono text-[11px] text-[#5B6877] tabular-nums">
                            {formatMoney(lo.cost, lo.currency)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'medical' && (
          <form onSubmit={handleSaveMedicalHistory} className="bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-4 max-w-3xl">
            <h3 className="font-semibold text-[#0F2A5C]">{tr(lang, 'التاريخ الطبي وسجل الحساسية', 'Medical History & Allergies')}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الحساسية الدوائية / الغذائية', 'Allergies')}</label>
                <input
                  value={mhForm.allergies}
                  onChange={(e) => setMhForm({ ...mhForm, allergies: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm"
                />
                <PresetChips
                  options={presets?.allergies}
                  currentValue={mhForm.allergies}
                  onSelect={(v) => setMhForm({ ...mhForm, allergies: v })}
                  mode="append"
                  lang={lang}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الأدوية الحالية', 'Current Medications')}</label>
                <input
                  value={mhForm.medications}
                  onChange={(e) => setMhForm({ ...mhForm, medications: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm"
                />
                <PresetChips
                  options={presets?.medications}
                  currentValue={mhForm.medications}
                  onSelect={(v) => setMhForm({ ...mhForm, medications: v })}
                  mode="append"
                  lang={lang}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الأمراض المزمنة', 'Chronic Diseases')}</label>
                <input
                  value={mhForm.chronicDiseases}
                  onChange={(e) => setMhForm({ ...mhForm, chronicDiseases: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm"
                />
                <PresetChips
                  options={presets?.chronic_diseases}
                  currentValue={mhForm.chronicDiseases}
                  onSelect={(v) => setMhForm({ ...mhForm, chronicDiseases: v })}
                  mode="append"
                  lang={lang}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'فصيلة الدم', 'Blood Group')}</label>
                <select
                  value={mhForm.bloodGroup}
                  onChange={(e) => setMhForm({ ...mhForm, bloodGroup: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm"
                >
                  <option value="">—</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 flex items-center gap-6 text-sm text-[#29323D]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={mhForm.smoking} onChange={(e) => setMhForm({ ...mhForm, smoking: e.target.checked })} />
                  <span>{tr(lang, 'مدخن', 'Smoker')}</span>
                </label>
                {p.gender === 'female' && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={mhForm.pregnant} onChange={(e) => setMhForm({ ...mhForm, pregnant: e.target.checked })} />
                    <span>{tr(lang, 'حمل حالي', 'Pregnant')}</span>
                  </label>
                )}
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'ملاحظات طبية إضافية', 'Medical Notes')}</label>
                <textarea
                  rows={3}
                  value={mhForm.medicalNotes}
                  onChange={(e) => setMhForm({ ...mhForm, medicalNotes: e.target.value })}
                  className="w-full p-3 rounded-md border border-[#E1E6EC] text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#174A78] hover:bg-[#123A5E] text-white text-sm font-medium rounded-md cursor-pointer"
            >
              {tr(lang, 'حفظ التاريخ الطبي', 'Save Medical History')}
            </button>
          </form>
        )}

        {tab === 'visits' && (
          <div className="space-y-4">
            {dossier.visitClassification && (
              <div className="bg-white rounded-lg border border-[#C9DCEF] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <div className="text-sm font-bold text-[#0F2A5C]">
                    {tr(lang, 'تصنيف الزيارة اليوم:', 'Visit Classification Today:')}{' '}
                    <span className="text-[#174A78]">
                      {lang === 'ar' ? dossier.visitClassification.labelAr : dossier.visitClassification.labelEn}
                    </span>
                    {' · '}
                    <span className="font-mono tabular-nums text-[#2E9D72]">
                      {formatMoney(dossier.visitClassification.suggestedPriceUsd, 'USD')}
                    </span>
                  </div>
                  <div className="text-[#5B6877] tabular-nums">
                    {dossier.visitClassification.isFirstVisit
                      ? tr(
                          lang,
                          `أول زيارة للمريض (أكثر من ${dossier.visitClassification.thresholdDays} يوم تُحتسب معاينة بسعر $${dossier.visitClassification.consultationPriceUsd}).`,
                          `First visit (> ${dossier.visitClassification.thresholdDays}d = Consultation $${dossier.visitClassification.consultationPriceUsd}).`,
                        )
                      : tr(
                          lang,
                          `آخر زيارة بتاريخ ${dossier.visitClassification.lastVisitDate} — مضى ${dossier.visitClassification.daysSinceLastVisit} يوماً (أكثر من ${dossier.visitClassification.thresholdDays} يوم = معاينة $${dossier.visitClassification.consultationPriceUsd} · أقل أو يساوي = مراجعة $${dossier.visitClassification.followupPriceUsd}).`,
                          `Last visit ${dossier.visitClassification.lastVisitDate} — ${dossier.visitClassification.daysSinceLastVisit}d ago (> ${dossier.visitClassification.thresholdDays}d = Consultation $${dossier.visitClassification.consultationPriceUsd} · <= ${dossier.visitClassification.thresholdDays}d = Follow-up $${dossier.visitClassification.followupPriceUsd}).`,
                        )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const vc = dossier.visitClassification!;
                    try {
                      const daysText = vc.isFirstVisit
                        ? tr(lang, 'أول زيارة', 'First visit')
                        : tr(lang, `بعد ${vc.daysSinceLastVisit} يوم`, `after ${vc.daysSinceLastVisit}d`);
                      await apiFetch('/api/invoices', {
                        method: 'POST',
                        body: JSON.stringify({
                          patientId: p.id,
                          docType: 'invoice',
                          issueDate: new Date().toISOString().slice(0, 10),
                          currency: 'USD',
                          discount: 0,
                          notes: '',
                          items: [
                            {
                              description: `${lang === 'ar' ? vc.labelAr : vc.labelEn} (${daysText})`,
                              qty: 1,
                              unitPrice: vc.suggestedPriceUsd,
                            },
                          ],
                        }),
                      });
                      await loadDossier(p.id);
                      onNotify(
                        tr(
                          lang,
                          `تم إصدار فاتورة ${vc.labelAr} بقيمة $${vc.suggestedPriceUsd}.`,
                          `Created ${vc.labelEn} invoice ($${vc.suggestedPriceUsd}).`,
                        ),
                      );
                    } catch (err) {
                      onNotify((err as Error).message, 'error');
                    }
                  }}
                  className="px-4 py-2 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer whitespace-nowrap"
                >
                  {tr(
                    lang,
                    `إصدار فاتورة ${dossier.visitClassification.labelAr} (${formatMoney(dossier.visitClassification.suggestedPriceUsd, 'USD')})`,
                    `Invoice ${dossier.visitClassification.labelEn} (${formatMoney(dossier.visitClassification.suggestedPriceUsd, 'USD')})`,
                  )}
                </button>
              </div>
            )}

            <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-xs text-[#5B6877]">
                  <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ والوقت', 'Date & Time')}</th>
                  <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الإجراء', 'Treatment')}</th>
                  <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المدة', 'Duration')}</th>
                  <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الحالة', 'Status')}</th>
                </tr>
              </thead>
              <tbody>
                {dossier.appointments.length === 0 ? (
                  <tr><td colSpan={4} className="p-8 text-center text-[#5B6877]">{tr(lang, 'لا توجد زيارات مسجلة.', 'No visits recorded.')}</td></tr>
                ) : (
                  dossier.appointments.map((a) => (
                    <tr key={a.id} className="border-b border-[#F0F2F5]">
                      <td className="py-2.5 px-4 font-mono text-xs" dir="ltr">{a.start_datetime.replace('T', ' ').slice(0, 16)}</td>
                      <td className="py-2.5 px-4">{a.treatment_type}</td>
                      <td className="py-2.5 px-4 text-xs text-[#5B6877]">{a.duration_min} min</td>
                      <td className={`py-2.5 px-4 text-xs font-medium ${APPT_STATUS_META[a.status]?.color || ''}`}>
                        {APPT_STATUS_META[a.status]?.[lang] || a.status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>
          </div>
        )}

        {tab === 'chart' && (
          <OdontogramView
            lang={lang}
            patients={[p]}
            fixedPatientId={p.id}
            clinicSettings={clinicSettings}
            presets={presets}
            onPrintDoc={onPrint}
            onNotify={onNotify}
          />
        )}

        {tab === 'treatments' && (
          <div className="space-y-4">
            <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-hidden">
              <div className="px-5 py-3 border-b border-[#E1E6EC] text-sm font-semibold">{tr(lang, 'العلاجات المسجلة', 'Performed Treatments')}</div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-xs text-[#5B6877]">
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الإجراء', 'Procedure')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'السن', 'FDI')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'السعر', 'Price')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dossier.treatments.length === 0 ? (
                    <tr><td colSpan={4} className="p-6 text-center text-[#5B6877]">{tr(lang, 'لا توجد علاجات مسجلة.', 'No treatments recorded.')}</td></tr>
                  ) : (
                    dossier.treatments.map((t) => (
                      <tr key={t.id} className="border-b border-[#F0F2F5]">
                        <td className="py-2.5 px-4 font-medium">{t.procedure_name}</td>
                        <td className="py-2.5 px-4 font-mono text-xs">{t.fdi_number || '—'}</td>
                        <td className="py-2.5 px-4 font-mono text-xs">{formatShortDate(t.treatment_date, lang)}</td>
                        <td className={`py-2.5 px-4 font-mono tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(t.price, t.currency)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {dossier.plans.length > 0 && (
              <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-3">
                <h3 className="text-sm font-semibold">{tr(lang, 'الخطط العلاجية', 'Treatment Plans')}</h3>
                {dossier.plans.map((pl) => {
                  const done = pl.sessions.filter((s) => s.status === 'completed').length;
                  const pct = pl.sessions.length > 0 ? Math.round((done / pl.sessions.length) * 100) : 0;
                  return (
                    <div key={pl.id} className="p-3.5 bg-[#F8FAFC] rounded-md border border-[#E1E6EC]">
                      <div className="flex justify-between items-center text-sm font-medium">
                        <span>{pl.title}</span>
                        <span className="font-mono text-[#174A78]">{pct}%</span>
                      </div>
                      <div className="mt-2 h-1.5 bg-[#E1E6EC] rounded-full overflow-hidden">
                        <div className="h-full bg-[#2E9D72]" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="mt-2 text-xs text-[#5B6877] flex gap-3">
                        <span>{tr(lang, 'الإجمالي:', 'Total:')} {formatMoney(pl.total_cost, pl.currency)}</span>
                        <span>{tr(lang, 'المدفوع:', 'Paid:')} {formatMoney(pl.paid_amount, pl.currency)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'imaging' && (() => {
          const categories: Array<{ key: string; ar: string; en: string }> = [
            { key: 'all', ar: 'الكل', en: 'All' },
            { key: 'panoramic', ar: 'بانورامية', en: 'Panoramic' },
            { key: 'periapical', ar: 'ذروية', en: 'Periapical' },
            { key: 'bitewing', ar: 'إطباقية', en: 'Bitewing' },
            { key: 'intraoral', ar: 'سريرية', en: 'Intraoral' },
            { key: 'before_after', ar: 'قبل / بعد', en: 'Before / After' },
            { key: 'pdf', ar: 'PDF', en: 'PDF' },
          ];
          const filteredAttachments = dossier.attachments.filter((att) => {
            if (imgFilter === 'all') return true;
            if (imgFilter === 'before_after') return att.category === 'before' || att.category === 'after';
            if (imgFilter === 'pdf') return att.mime_type === 'application/pdf' || att.category === 'pdf';
            return att.category === imgFilter;
          });

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[#0F2A5C]">{tr(lang, 'الصور السريرية والأشعة والملفات', 'Radiographs, Photos & PDFs')}</h3>
                <div className="flex items-center gap-2">
                  {beforeImg && afterImg && (
                    <button
                      type="button"
                      onClick={() => {
                        setCompareItem(beforeImg);
                        setViewerItem(afterImg);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#FBF5E8] text-[#8E6F36] border border-[#E8D7B2] rounded-md cursor-pointer whitespace-nowrap"
                    >
                      <Columns2 className="w-4 h-4" />
                      <span>{tr(lang, 'مقارنة قبل وبعد', 'Compare Before / After')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => quickFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{tr(lang, 'اختيار صور من الكمبيوتر', 'Choose Files')}</span>
                  </button>
                </div>
              </div>

              {/* Permanent Drag & Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setImgDragOver(true);
                }}
                onDragLeave={() => setImgDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setImgDragOver(false);
                  if (e.dataTransfer.files?.length) {
                    void stageImagingFiles(e.dataTransfer.files, true);
                  }
                }}
                onClick={() => quickFileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') quickFileInputRef.current?.click();
                }}
                className={`rounded-lg border border-dashed p-5 text-center cursor-pointer transition-colors ${
                  imgDragOver ? 'border-[#174A78] bg-[#EEF4FA]' : 'border-[#C4CFD9] bg-[#FAFBFD] hover:border-[#174A78] hover:bg-[#F3F7FC]'
                }`}
              >
                <Upload className="w-6 h-6 mx-auto text-[#174A78] mb-1.5" />
                <div className="text-xs font-semibold text-[#0F2A5C]">
                  {tr(lang, 'اسحب وأفلت صور الأشعة أو ملفات PDF هنا (يدعم رفع عدة ملفات معاً)', 'Drag & drop radiographs or PDF reports here (multi-file supported)')}
                </div>
                <div className="text-[11px] text-[#5B6877] mt-1">
                  {tr(lang, 'الصيغ المقبولة: JPEG · PNG · WEBP · GIF · PDF · الحد الأقصى 12 ميجابايت لكل ملف', 'Accepted: JPEG · PNG · WEBP · GIF · PDF · Max 12 MB per file')}
                </div>
              </div>

              {/* Category Filter */}
              <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md overflow-x-auto w-fit max-w-full">
                {categories.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setImgFilter(c.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      imgFilter === c.key ? 'bg-white text-[#174A78] shadow-xs' : 'text-[#5B6877] hover:text-[#29323D]'
                    }`}
                  >
                    {c[lang]}
                  </button>
                ))}
              </div>

              {filteredAttachments.length === 0 ? (
                <div className="p-10 bg-white rounded-lg border border-[#E1E6EC] text-center text-sm text-[#5B6877]">
                  {dossier.attachments.length === 0
                    ? tr(lang, 'لا توجد صور أشعة أو مرفقات لهذا المريض بعد.', 'No medical imaging or attachments yet.')
                    : tr(lang, 'لا توجد ملفات مطابقة للتصنيف المختار.', 'No files match this filter.')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredAttachments.map((att) => (
                    <div key={att.id} className="bg-white rounded-lg border border-[#E1E6EC] overflow-hidden flex flex-col">
                      <button
                        type="button"
                        onClick={() => {
                          setCompareItem(null);
                          setViewerItem(att);
                        }}
                        className="aspect-[4/3] bg-[#0F172A] overflow-hidden cursor-pointer flex items-center justify-center"
                      >
                        {att.mime_type === 'application/pdf' ? (
                          <FileText className="w-12 h-12 text-white/70" />
                        ) : (
                          <img src={att.url} alt={att.title} referrerPolicy="no-referrer" className="w-full h-full object-cover hover:scale-105 transition-transform" />
                        )}
                      </button>
                      <div className="p-3.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#29323D] truncate">{att.title}</div>
                          <div className="text-[11px] text-[#5B6877] mt-0.5 tabular-nums">
                            {att.category} · {att.taken_date}
                            {att.fdi_number ? ` · FDI ${att.fdi_number}` : ''}
                          </div>
                          {att.notes && <div className="text-[11px] text-[#6B7A8C] truncate mt-0.5">{att.notes}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'attachment', id: att.id, label: att.title })}
                          className="p-1 text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                          title={tr(lang, 'حذف', 'Delete')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {tab === 'rx' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0F2A5C]">
                  {tr(lang, 'الوصفات الطبية وطلبات التحاليل', 'Prescriptions & Lab Requests')}
                </h3>
                <div className="text-[11px] text-[#5B6877]" dir="ltr">
                  Dr. Maysam Alhaj Hamdo · DR MAYSAM Identity
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    resetRxForm('lab');
                    setRxOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#EAF1F8] hover:bg-[#DCE8F4] text-[#174A78] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{tr(lang, 'طلب تحاليل طبية', 'New Lab Order')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetRxForm('medication');
                    setRxOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{tr(lang, 'وصفة طبية جديدة', 'New Prescription')}</span>
                </button>
              </div>
            </div>
            {dossier.prescriptions.length === 0 ? (
              <div className="p-8 bg-white rounded-lg border border-[#E1E6EC] text-center text-sm text-[#5B6877]">
                {tr(lang, 'لا توجد وصفات طبية أو طلبات تحاليل مسجلة.', 'No prescriptions or lab orders recorded.')}
              </div>
            ) : (
              <div className="space-y-3">
                {dossier.prescriptions.map((rx) => {
                  const meds = (() => {
                    try {
                      return JSON.parse(rx.medications_json || '[]') as PrescriptionMedication[];
                    } catch {
                      return [];
                    }
                  })();
                  const labs = (() => {
                    try {
                      return JSON.parse(rx.lab_tests_json || '[]') as PrescriptionLabTest[];
                    } catch {
                      return [];
                    }
                  })();
                  const typeLabel =
                    meds.length > 0 && labs.length > 0
                      ? tr(lang, 'أدوية وتحاليل', 'Meds & Labs')
                      : labs.length > 0
                      ? tr(lang, 'تحاليل طبية', 'Lab Tests')
                      : tr(lang, 'أدوية', 'Medications');
                  return (
                    <div key={rx.id} className="bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0F2A5C] truncate">
                          {rx.rx_number} — {rx.diagnosis || typeLabel}
                        </div>
                        <div className="text-xs text-[#5B6877] mt-0.5 tabular-nums flex flex-wrap items-center gap-2">
                          <span>{typeLabel}</span>
                          <span>·</span>
                          <span>{formatShortDate(rx.issue_date, lang)}</span>
                          <span>·</span>
                          <span dir="ltr">{rx.doctor_name || 'Dr. Maysam Alhaj Hamdo'}</span>
                          {meds.length > 0 && (
                            <>
                              <span>·</span>
                              <span>{meds.length} {tr(lang, 'دواء', 'med(s)')}</span>
                            </>
                          )}
                          {labs.length > 0 && (
                            <>
                              <span>·</span>
                              <span>{labs.length} {tr(lang, 'تحليل', 'test(s)')}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onPrint({
                              kind: 'prescription',
                              prescription: rx,
                              patientName: p.full_name,
                              patientCode: p.patient_code,
                              patientPhone: p.phone,
                              patientAge: age,
                              patientGender: p.gender,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#EAF1F8] hover:bg-[#DCE8F4] text-[#174A78] rounded-md cursor-pointer whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'طباعة / PDF', 'Print / PDF')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'prescription', id: rx.id, label: rx.rx_number })}
                          className="p-1.5 text-[#8CA0B5] hover:text-[#D9534F] rounded-md cursor-pointer"
                          title={tr(lang, 'حذف', 'Delete')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'finance' && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  onPrint({
                    kind: 'statement',
                    patientName: p.full_name,
                    patientCode: p.patient_code,
                    invoices: dossier.invoices,
                    payments: dossier.payments,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{tr(lang, 'طباعة كشف حساب المريض', 'Print Statement')}</span>
              </button>
            </div>
            <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-hidden">
              <div className="px-5 py-3 border-b border-[#E1E6EC] text-sm font-semibold">{tr(lang, 'الفواتير', 'Invoices')}</div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الرقم', 'No')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'الإجمالي', 'Total')}</th>
                    <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'المدفوع', 'Paid')}</th>
                    <th className="py-2.5 px-4 text-center">{tr(lang, 'طباعة', 'Print')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dossier.invoices.map((inv) => (
                    <tr key={inv.id} className="border-b border-[#F0F2F5]">
                      <td className="py-2.5 px-4 font-mono">{inv.invoice_number}</td>
                      <td className="py-2.5 px-4">{formatShortDate(inv.issue_date, lang)}</td>
                      <td className={`py-2.5 px-4 font-mono tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(inv.total, inv.currency)}</td>
                      <td className={`py-2.5 px-4 font-mono tabular-nums text-[#2E9D72] ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(inv.paid_amount, inv.currency)}</td>
                      <td className="py-2.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            onPrint({ kind: 'invoice', invoice: inv, patientName: p.full_name, patientCode: p.patient_code, patientPhone: p.phone })
                          }
                          className="text-[#174A78] hover:underline cursor-pointer"
                        >
                          <Printer className="w-4 h-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Viewer & Modals */}
        {viewerItem && (
          <MedicalImagingViewer
            lang={lang}
            item={viewerItem}
            compareItem={compareItem}
            onClose={() => {
              setViewerItem(null);
              setCompareItem(null);
            }}
          />
        )}

        {imgFormOpen && (
          <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveAttachment}
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
              className="w-full max-w-2xl bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#0F2A5C]">
                    {tr(lang, 'رفع الصور الشعاعية إلى ملف المريض', 'Upload Radiographs to Patient Profile')}
                  </h3>
                  <p className="text-xs text-[#5B6877] mt-0.5">
                    {tr(lang, 'صور (JPEG, PNG, WEBP, GIF) أو PDF فقط · حتى 12 ميجابايت للملف الواحد', 'Images (JPEG, PNG, WEBP, GIF) or PDF only · max 12 MB per file')}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={imgUploading}
                  onClick={resetImagingModal}
                  className="p-1.5 text-[#5B6877] hover:bg-[#F3F5F7] rounded-md cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Dropzone inside Modal */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setImgDragOver(true);
                }}
                onDragLeave={() => setImgDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setImgDragOver(false);
                  if (e.dataTransfer.files?.length) {
                    void stageImagingFiles(e.dataTransfer.files, true);
                  }
                }}
                onClick={() => quickFileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') quickFileInputRef.current?.click();
                }}
                className={`rounded-md border border-dashed p-4 text-center cursor-pointer transition-colors ${
                  imgDragOver ? 'border-[#174A78] bg-[#EEF4FA]' : 'border-[#CBD4DF] bg-[#FAFBFD] hover:border-[#174A78]'
                }`}
              >
                <Upload className="w-5 h-5 mx-auto text-[#174A78] mb-1" />
                <span className="text-xs font-medium text-[#174A78]">
                  {tr(lang, 'اسحب وأفلت ملفات إضافية هنا أو انقر لاختيارها من الكمبيوتر', 'Drop additional files here or click to browse')}
                </span>
              </div>

              {/* Queued Files Previews */}
              {imgQueue.length > 0 && (
                <div className="space-y-2 max-h-56 overflow-y-auto pe-1">
                  {imgQueue.map((q) => (
                    <div key={q.id} className="flex items-center gap-3 p-2.5 rounded-md border border-[#E1E6EC] bg-[#FAFBFD]">
                      <div className="w-14 h-12 rounded bg-[#0F172A] shrink-0 overflow-hidden flex items-center justify-center">
                        {q.mimeType === 'application/pdf' ? (
                          <FileText className="w-5 h-5 text-white/80" />
                        ) : (
                          <img src={q.url} alt={q.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <input
                          type="text"
                          required
                          value={q.title}
                          onChange={(e) =>
                            setImgQueue((prev) => prev.map((it) => (it.id === q.id ? { ...it, title: e.target.value } : it)))
                          }
                          placeholder={tr(lang, 'عنوان الملف الشعاعي', 'File title')}
                          className="w-full h-8 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                        />
                        <div className="text-[11px] text-[#5B6877] flex items-center gap-2 tabular-nums">
                          <span className="truncate max-w-[200px]">{q.fileName}</span>
                          <span>·</span>
                          <span>{formatFileSize(q.sizeBytes)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={imgUploading}
                        onClick={() => setImgQueue((prev) => prev.filter((it) => it.id !== q.id))}
                        className="p-1.5 text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                        title={tr(lang, 'إزالة', 'Remove')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Shared Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[#5B6877] mb-1">{tr(lang, 'التصنيف', 'Category')}</label>
                  <select
                    value={imgForm.category}
                    onChange={(e) => setImgForm({ ...imgForm, category: e.target.value as Attachment['category'] })}
                    className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs"
                  >
                    <option value="panoramic">{tr(lang, 'أشعة بانورامية', 'Panoramic X-ray')}</option>
                    <option value="periapical">{tr(lang, 'أشعة ذروية (Periapical)', 'Periapical X-ray')}</option>
                    <option value="bitewing">{tr(lang, 'أشعة إطباقية (Bitewing)', 'Bitewing X-ray')}</option>
                    <option value="intraoral">{tr(lang, 'صورة سريرية داخل الفم', 'Intraoral Photo')}</option>
                    <option value="before">{tr(lang, 'صورة قبل العلاج', 'Before Photo')}</option>
                    <option value="after">{tr(lang, 'صورة بعد العلاج', 'After Photo')}</option>
                    <option value="pdf">{tr(lang, 'تقرير PDF', 'PDF Report')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#5B6877] mb-1">{tr(lang, 'تاريخ التصوير', 'Taken Date')}</label>
                  <input
                    type="date"
                    value={imgForm.takenDate}
                    onChange={(e) => setImgForm({ ...imgForm, takenDate: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#5B6877] mb-1">{tr(lang, 'رقم السن FDI (اختياري)', 'Tooth FDI (Optional)')}</label>
                  <input
                    type="number"
                    min={11}
                    max={85}
                    placeholder="e.g. 16"
                    value={imgForm.fdiNumber}
                    onChange={(e) => setImgForm({ ...imgForm, fdiNumber: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#5B6877] mb-1">{tr(lang, 'ملاحظات سريرية (اختياري)', 'Clinical Notes (Optional)')}</label>
                <textarea
                  rows={2}
                  value={imgForm.notes}
                  onChange={(e) => setImgForm({ ...imgForm, notes: e.target.value })}
                  placeholder={tr(lang, 'مثال: مرسلة من المريض عبر واتساب للمتابعة قبل علاج الجذور', 'e.g. Sent by patient prior to root canal review')}
                  className="w-full p-2.5 rounded-md border border-[#E1E6EC] text-xs"
                />
              </div>

              {imgUploadProgress && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#5B6877] tabular-nums">
                    <span>{tr(lang, 'جاري الرفع والحفظ...', 'Uploading...')}</span>
                    <span>
                      {imgUploadProgress.done} / {imgUploadProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#E1E6EC] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#174A78] transition-all"
                      style={{ width: `${Math.round((imgUploadProgress.done / imgUploadProgress.total) * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#F0F2F5]">
                <button
                  type="button"
                  disabled={imgUploading}
                  onClick={resetImagingModal}
                  className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer"
                >
                  {tr(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={imgQueue.length === 0 || imgUploading}
                  className="px-5 py-2 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer disabled:opacity-50"
                >
                  {imgQueue.length <= 1
                    ? tr(lang, 'حفظ الصورة الشعاعية', 'Save Radiograph')
                    : tr(lang, `حفظ ${imgQueue.length} ملفات`, `Save ${imgQueue.length} Files`)}
                </button>
              </div>
            </form>
          </div>
        )}

        {rxOpen && (
          <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => handleSaveRx(e, rxPrintAfterSave)}
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
              className="w-full max-w-2xl bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-4 max-h-[92vh] overflow-y-auto"
            >
              {/* Branded Modal Header */}
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E1E6EC]">
                <div>
                  <h3 className="text-base font-bold text-[#0F2A5C]">
                    {tr(lang, 'إصدار وصفة طبية / طلب تحاليل', 'New Prescription / Lab Order')}
                  </h3>
                  <div className="text-xs text-[#B4863A] font-medium" dir="ltr">
                    Dr. Maysam Alhaj Hamdo · DR MAYSAM
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRxOpen(false)}
                  className="p-1.5 text-[#5B6877] hover:bg-[#F3F5F7] rounded-md cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Type Switcher */}
              <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md w-fit">
                {(
                  [
                    { key: 'medication', ar: 'أدوية (Rx)', en: 'Medications (Rx)' },
                    { key: 'lab', ar: 'تحاليل طبية', en: 'Lab Tests' },
                    { key: 'both', ar: 'أدوية وتحاليل معاً', en: 'Both Combined' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() =>
                      setRxForm((f) => ({
                        ...f,
                        rxType: opt.key,
                        medications:
                          (opt.key === 'medication' || opt.key === 'both') && f.medications.length === 0
                            ? [{ name: '', dose: '', duration: '', notes: '' }]
                            : f.medications,
                      }))
                    }
                    className={`px-3.5 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                      rxForm.rxType === opt.key ? 'bg-[#174A78] text-white' : 'text-[#5B6877] hover:text-[#29323D]'
                    }`}
                  >
                    {opt[lang]}
                  </button>
                ))}
              </div>

              {/* Doctor, Date, Diagnosis */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[#5B6877] mb-1">{tr(lang, 'اسم الطبيب/ة', 'Doctor Name')}</label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={rxForm.doctorName}
                    onChange={(e) => setRxForm({ ...rxForm, doctorName: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#5B6877] mb-1">{tr(lang, 'تاريخ الإصدار', 'Issue Date')}</label>
                  <input
                    type="date"
                    required
                    value={rxForm.issueDate}
                    onChange={(e) => setRxForm({ ...rxForm, issueDate: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#5B6877] mb-1">{tr(lang, 'التشخيص السريري', 'Diagnosis')}</label>
                  <input
                    type="text"
                    placeholder={tr(lang, 'مثال: قبل الزرع / التهاب لثوي', 'e.g. Pre-implant / Pulpitis')}
                    value={rxForm.diagnosis}
                    onChange={(e) => setRxForm({ ...rxForm, diagnosis: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs"
                  />
                </div>
              </div>

              {/* MEDICATIONS SECTION */}
              {(rxForm.rxType === 'medication' || rxForm.rxType === 'both') && (
                <div className="space-y-2.5 pt-2 border-t border-[#E1E6EC]">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-[#0F2A5C]">{tr(lang, 'الأدوية الموصوفة (℞)', 'Medications (℞)')}</div>
                    <button
                      type="button"
                      onClick={() =>
                        setRxForm({ ...rxForm, medications: [...rxForm.medications, { name: '', dose: '', duration: '', notes: '' }] })
                      }
                      className="text-xs text-[#174A78] hover:underline cursor-pointer"
                    >
                      + {tr(lang, 'إضافة دواء آخر', 'Add Medication')}
                    </button>
                  </div>
                  {rxForm.medications.map((med, i) => (
                    <div key={i} className="p-3 bg-[#FAFBFD] border border-[#E1E6EC] rounded-md space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          placeholder={tr(lang, 'اسم الدواء', 'Medication')}
                          value={med.name}
                          onChange={(e) => {
                            const next = [...rxForm.medications];
                            next[i] = { ...next[i], name: e.target.value };
                            setRxForm({ ...rxForm, medications: next });
                          }}
                          className="sm:col-span-5 h-9 px-2.5 rounded-md border border-[#E1E6EC] bg-white text-xs"
                        />
                        <input
                          placeholder={tr(lang, 'الجرعة', 'Dose')}
                          value={med.dose}
                          onChange={(e) => {
                            const next = [...rxForm.medications];
                            next[i] = { ...next[i], dose: e.target.value };
                            setRxForm({ ...rxForm, medications: next });
                          }}
                          className="sm:col-span-3 h-9 px-2.5 rounded-md border border-[#E1E6EC] bg-white text-xs"
                        />
                        <input
                          placeholder={tr(lang, 'المدة', 'Duration')}
                          value={med.duration}
                          onChange={(e) => {
                            const next = [...rxForm.medications];
                            next[i] = { ...next[i], duration: e.target.value };
                            setRxForm({ ...rxForm, medications: next });
                          }}
                          className="sm:col-span-3 h-9 px-2.5 rounded-md border border-[#E1E6EC] bg-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRxForm({ ...rxForm, medications: rxForm.medications.filter((_, idx) => idx !== i) })
                          }
                          className="sm:col-span-1 flex justify-center text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                          title={tr(lang, 'إزالة', 'Remove')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        placeholder={tr(lang, 'ملاحظة خاصة بالدواء (مثال: بعد الأكل)', 'Medication note (optional)')}
                        value={med.notes || ''}
                        onChange={(e) => {
                          const next = [...rxForm.medications];
                          next[i] = { ...next[i], notes: e.target.value };
                          setRxForm({ ...rxForm, medications: next });
                        }}
                        className="w-full h-8 px-2.5 rounded-md border border-[#E1E6EC] bg-white text-[11px]"
                      />
                      <div className="space-y-1">
                        <PresetChips
                          options={presets?.rx_medications}
                          currentValue={med.name}
                          onSelect={(v) => {
                            const next = [...rxForm.medications];
                            next[i] = { ...next[i], name: v };
                            setRxForm({ ...rxForm, medications: next });
                          }}
                          mode="replace"
                          lang={lang}
                        />
                        <PresetChips
                          options={presets?.rx_doses}
                          currentValue={med.dose}
                          onSelect={(v) => {
                            const next = [...rxForm.medications];
                            next[i] = { ...next[i], dose: v };
                            setRxForm({ ...rxForm, medications: next });
                          }}
                          mode="replace"
                          lang={lang}
                        />
                        <PresetChips
                          options={presets?.rx_durations}
                          currentValue={med.duration}
                          onSelect={(v) => {
                            const next = [...rxForm.medications];
                            next[i] = { ...next[i], duration: v };
                            setRxForm({ ...rxForm, medications: next });
                          }}
                          mode="replace"
                          lang={lang}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* LAB TESTS SECTION */}
              {(rxForm.rxType === 'lab' || rxForm.rxType === 'both') && (
                <div className="space-y-3 pt-2 border-t border-[#E1E6EC]">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-[#0F2A5C]">
                      {tr(lang, 'التحاليل والفحوصات المخبرية', 'Laboratory Tests')}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setRxForm({ ...rxForm, labTests: [...rxForm.labTests, { name: '', category: '', notes: '' }] })
                      }
                      className="text-xs text-[#174A78] hover:underline cursor-pointer"
                    >
                      + {tr(lang, 'إضافة تحليل يدوي', 'Add Custom Test')}
                    </button>
                  </div>

                  {/* 1-Click Dental Lab Test Quick Picks */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-[#5B6877]">
                      {tr(lang, 'اختيار سريع للتحاليل الشائعة في طب الأسنان:', 'Quick-pick common dental lab tests:')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {DENTAL_LAB_PRESETS.map((preset) => {
                        const selected = rxForm.labTests.some((l) => l.name === preset.name);
                        return (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() =>
                              setRxForm((f) => ({
                                ...f,
                                labTests: selected
                                  ? f.labTests.filter((l) => l.name !== preset.name)
                                  : [...f.labTests, { name: preset.name, category: preset.category, notes: '' }],
                              }))
                            }
                            dir="ltr"
                            className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer transition-colors ${
                              selected
                                ? 'bg-[#174A78] text-white border-[#174A78] font-medium'
                                : 'bg-white text-[#29323D] border-[#DCE3EB] hover:border-[#174A78]'
                            }`}
                          >
                            {preset.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {rxForm.labTests.length > 0 && (
                    <div className="space-y-2">
                      {rxForm.labTests.map((lab, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 bg-[#FAFBFD] border border-[#E1E6EC] rounded-md">
                          <input
                            placeholder={tr(lang, 'اسم التحليل', 'Test name')}
                            value={lab.name}
                            onChange={(e) => {
                              const next = [...rxForm.labTests];
                              next[idx] = { ...next[idx], name: e.target.value };
                              setRxForm({ ...rxForm, labTests: next });
                            }}
                            className="sm:col-span-5 h-8 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                          />
                          <input
                            placeholder={tr(lang, 'التصنيف', 'Category')}
                            value={lab.category || ''}
                            onChange={(e) => {
                              const next = [...rxForm.labTests];
                              next[idx] = { ...next[idx], category: e.target.value };
                              setRxForm({ ...rxForm, labTests: next });
                            }}
                            className="sm:col-span-3 h-8 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                          />
                          <input
                            placeholder={tr(lang, 'ملاحظة (صائم / سبب)', 'Notes')}
                            value={lab.notes || ''}
                            onChange={(e) => {
                              const next = [...rxForm.labTests];
                              next[idx] = { ...next[idx], notes: e.target.value };
                              setRxForm({ ...rxForm, labTests: next });
                            }}
                            className="sm:col-span-3 h-8 px-2.5 rounded border border-[#E1E6EC] bg-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setRxForm({ ...rxForm, labTests: rxForm.labTests.filter((_, i) => i !== idx) })
                            }
                            className="sm:col-span-1 flex justify-center text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                            title={tr(lang, 'إزالة', 'Remove')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs text-[#5B6877] mb-1">
                  {tr(lang, 'تعليمات وإرشادات العناية للمريض', 'Patient Instructions')}
                </label>
                <textarea
                  rows={2}
                  placeholder={tr(lang, 'مثال: إحضار نتائج التحاليل في الجلسة القادمة / الالتزام بالجرعات...', 'e.g. Bring lab results to next appointment...')}
                  value={rxForm.instructions}
                  onChange={(e) => setRxForm({ ...rxForm, instructions: e.target.value })}
                  className="w-full p-2.5 rounded-md border border-[#E1E6EC] text-xs"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#F0F2F5]">
                <button type="button" onClick={() => setRxOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">
                  {tr(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  onClick={() => setRxPrintAfterSave(false)}
                  className="px-4 py-2 text-xs font-medium bg-[#EAF1F8] hover:bg-[#DCE8F4] text-[#174A78] rounded-md cursor-pointer"
                >
                  {tr(lang, 'حفظ الوصفة فقط', 'Save Only')}
                </button>
                <button
                  type="submit"
                  onClick={() => setRxPrintAfterSave(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'حفظ وطباعة / PDF', 'Save & Print / PDF')}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        <ConfirmModal
          open={Boolean(deleteTarget)}
          lang={lang}
          title={
            deleteTarget?.kind === 'patient'
              ? tr(lang, 'حذف ملف المريض؟', 'Delete Patient Record?')
              : deleteTarget?.kind === 'prescription'
              ? tr(lang, 'حذف الوصفة الطبية؟', 'Delete Prescription?')
              : tr(lang, 'حذف المرفق؟', 'Delete Attachment?')
          }
          description={tr(
            lang,
            `سيتم حذف "${deleteTarget?.label || ''}" نهائياً من قاعدة البيانات المحلية.`,
            `This will permanently delete "${deleteTarget?.label || ''}" from the local database.`,
          )}
          confirmLabel={tr(lang, 'حذف نهائي', 'Delete')}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    );
  }

  // ================= DIRECTORY VIEW =================
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className={`w-4 h-4 text-[#8CA0B5] absolute top-1/2 -translate-y-1/2 ${lang === 'ar' ? 'right-3' : 'left-3'}`} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(lang, 'ابحث بالاسم أو رقم الملف أو الهاتف...', 'Search name, code, or phone...')}
            className={`w-full h-10 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm focus:outline-none focus:border-[#174A78] ${
              lang === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-[#5B6877] tabular-nums">
            {total.toLocaleString()} {tr(lang, 'مريض مسجل', 'patients')}
          </span>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(lang, 'إضافة مريض جديد', 'New Patient')}</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-xs text-[#5B6877]">
              <th className={`py-3 px-4 font-medium ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'رقم الملف', 'Code')}</th>
              <th className={`py-3 px-4 font-medium ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'اسم المريض', 'Patient Name')}</th>
              <th className={`py-3 px-4 font-medium ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الهاتف', 'Phone')}</th>
              <th className={`py-3 px-4 font-medium ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'العمر / الجنس', 'Age / Gender')}</th>
              <th className={`py-3 px-4 font-medium ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'الرصيد المتبقي', 'Balance Due')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="p-8 text-center text-[#5B6877]">{tr(lang, 'جاري تحميل المرضى...', 'Loading patients...')}</td></tr>
            ) : patients.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-[#5B6877]">{tr(lang, 'لا توجد نتائج مطابقة.', 'No patients found.')}</td></tr>
            ) : (
              patients.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => onSelectPatient(p.id)}
                  className="border-b border-[#F0F2F5] last:border-b-0 hover:bg-[#F5F8FB] cursor-pointer transition-colors"
                >
                  <td className="py-3 px-4 font-mono text-xs text-[#5B6877]">{p.patient_code}</td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#174A78]">{p.full_name}</div>
                    {p.allergies && p.allergies !== 'لا يوجد' && (
                      <div className="text-[11px] text-[#D9534F]">{tr(lang, 'حساسية:', 'Allergy:')} {p.allergies}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#29323D]" dir="ltr">{p.phone}</td>
                  <td className="py-3 px-4 text-xs text-[#5B6877]">
                    {calculateAge(p.birth_date) ?? '—'} · {p.gender === 'female' ? tr(lang, 'أنثى', 'Female') : tr(lang, 'ذكر', 'Male')}
                  </td>
                  <td className={`py-3 px-4 font-mono tabular-nums text-xs font-semibold ${lang === 'ar' ? 'text-left' : 'text-right'} ${(p.balance_usd || 0) > 0 ? 'text-[#D9534F]' : 'text-[#2E9D72]'}`}>
                    {formatMoney(p.balance_usd || 0, 'USD')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {total > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#E1E6EC] bg-[#FAFBFD] text-xs text-[#5B6877]">
            <span className="tabular-nums">
              {tr(
                lang,
                `عرض ${(page * pageSize + 1).toLocaleString()}–${Math.min(total, (page + 1) * pageSize).toLocaleString()} من أصل ${total.toLocaleString()} مريض`,
                `Showing ${(page * pageSize + 1).toLocaleString()}–${Math.min(total, (page + 1) * pageSize).toLocaleString()} of ${total.toLocaleString()} patients`,
              )}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page === 0 || loading}
                onClick={() => {
                  const next = Math.max(0, page - 1);
                  setPage(next);
                  loadList(search, next);
                }}
                className="px-3 py-1.5 rounded border border-[#E1E6EC] bg-white hover:bg-[#F3F5F7] disabled:opacity-40 cursor-pointer"
              >
                {tr(lang, 'السابق', 'Previous')}
              </button>
              <span className="font-mono tabular-nums px-1" dir="ltr">
                {page + 1} / {Math.ceil(total / pageSize)}
              </span>
              <button
                type="button"
                disabled={(page + 1) * pageSize >= total || loading}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  loadList(search, next);
                }}
                className="px-3 py-1.5 rounded border border-[#E1E6EC] bg-white hover:bg-[#F3F5F7] disabled:opacity-40 cursor-pointer"
              >
                {tr(lang, 'التالي', 'Next')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleSavePatient} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-lg bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0F2A5C]">
              {editing ? tr(lang, 'تعديل بيانات المريض', 'Edit Patient') : tr(lang, 'إضافة مريض جديد', 'Add New Patient')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الاسم الكامل', 'Full Name')}</label>
                <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الجنس', 'Gender')}</label>
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as 'female' | 'male' })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
                  <option value="female">{tr(lang, 'أنثى', 'Female')}</option>
                  <option value="male">{tr(lang, 'ذكر', 'Male')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'تاريخ الميلاد', 'Birth Date')}</label>
                <input type="date" required value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'رقم الهاتف', 'Phone')}</label>
                <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" dir="ltr" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'العنوان', 'Address')}</label>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
                <PresetChips
                  options={presets?.cities_addresses}
                  currentValue={form.address}
                  onSelect={(v) => setForm({ ...form, address: v })}
                  mode="replace"
                  lang={lang}
                />
              </div>
              {!editing && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الحساسية', 'Allergies')}</label>
                    <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
                    <PresetChips
                      options={presets?.allergies}
                      currentValue={form.allergies}
                      onSelect={(v) => setForm({ ...form, allergies: v })}
                      mode="append"
                      lang={lang}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الأمراض المزمنة', 'Chronic Diseases')}</label>
                    <input value={form.chronicDiseases} onChange={(e) => setForm({ ...form, chronicDiseases: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
                    <PresetChips
                      options={presets?.chronic_diseases}
                      currentValue={form.chronicDiseases}
                      onSelect={(v) => setForm({ ...form, chronicDiseases: v })}
                      mode="append"
                      lang={lang}
                    />
                  </div>
                </>
              )}
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'ملاحظات', 'Notes')}</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2.5 rounded-md border border-[#E1E6EC] text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm border border-[#E1E6EC] rounded-md cursor-pointer">
                {tr(lang, 'إلغاء', 'Cancel')}
              </button>
              <button type="submit" className="px-5 py-2 text-sm bg-[#174A78] text-white rounded-md cursor-pointer">
                {tr(lang, 'حفظ المريض', 'Save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
