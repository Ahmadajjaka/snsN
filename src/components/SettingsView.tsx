import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Cloud,
  CloudUpload,
  Database,
  Download,
  FolderOpen,
  Gauge,
  HardDrive,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_FIELD_PRESETS,
  PRESET_CATEGORY_META,
  type FieldPresetsMap,
  type PresetCategoryKey,
} from '../../shared/presets';
import { apiFetch, downloadAuthenticatedFile } from '../lib/api';
import {
  connectGoogleDrive,
  deleteDriveBackup,
  disconnectGoogleDrive,
  downloadDriveBackup,
  getGoogleDriveSession,
  listDriveBackups,
  switchGoogleDriveAccount,
  uploadBackupToDrive,
  type DriveBackupFile,
} from '../lib/googleDrive';
import { tr } from '../lib/i18n';
import {
  checkFolderPermission,
  clearSavedBackupFolderHandle,
  downloadTextFile,
  getSavedBackupFolderHandle,
  isDirectoryPickerSupported,
  pickBackupFolder,
  writeSnapshotToPcFolder,
  type BackupDirectoryHandle,
} from '../lib/pcBackupFolder';
import type { AuditLog, AuthUser, BackupFileEntry, Lang } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { RxCatalogSettingsTab } from './RxCatalogSettingsTab';

interface SettingsViewProps {
  lang: Lang;
  user: AuthUser;
  clinicSettings: Record<string, string>;
  presets: FieldPresetsMap;
  onSettingsUpdated: (s: Record<string, string>) => void;
  onPresetsUpdated: (p: FieldPresetsMap) => void;
  onUserUpdated: (u: AuthUser) => void;
  onDatabaseWiped?: () => void;
  onChangeLang: (l: Lang) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsView({
  lang,
  user,
  clinicSettings,
  presets,
  onSettingsUpdated,
  onPresetsUpdated,
  onUserUpdated,
  onDatabaseWiped,
  onChangeLang,
  onNotify,
}: SettingsViewProps) {
  const [tab, setTab] = useState<'backup' | 'presets' | 'rx_catalog' | 'clinic' | 'users' | 'audit'>('backup');
  const [form, setForm] = useState<Record<string, string>>(clinicSettings);

  // Local backups & auto-backup scheduler state
  const [localBackups, setLocalBackups] = useState<BackupFileEntry[]>([]);
  const [integrity, setIntegrity] = useState<{ ok: boolean; result: string; sizeBytes: number; path: string } | null>(null);
  const [lastAutoBackup, setLastAutoBackup] = useState<string>('');
  const [backupsDir, setBackupsDir] = useState<string>('');
  const [busyBackup, setBusyBackup] = useState(false);

  // PC Folder (File System Access API)
  const fsSupported = isDirectoryPickerSupported();
  const [pcHandle, setPcHandle] = useState<BackupDirectoryHandle | null>(null);
  const [pcFolderPermitted, setPcFolderPermitted] = useState(false);
  const [pcLastBackup, setPcLastBackup] = useState<string>(() => localStorage.getItem('drmaysam_last_pc_auto_backup') || '');
  const [pcBusy, setPcBusy] = useState(false);

  // Smart presets editor state
  const [draftPresets, setDraftPresets] = useState<FieldPresetsMap>(presets);
  const [activePresetCat, setActivePresetCat] = useState<PresetCategoryKey>('allergies');
  const [newPresetText, setNewPresetText] = useState('');
  const [savingPresets, setSavingPresets] = useState(false);

  // Google Drive state (optional per user)
  const [driveConnected, setDriveConnected] = useState(() => getGoogleDriveSession().connected);
  const [driveEmail, setDriveEmail] = useState<string | null>(() => getGoogleDriveSession().user?.email || null);
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [driveBusy, setDriveBusy] = useState(false);

  // Users & audit
  const [staffUsers, setStaffUsers] = useState<Array<{ id: string; username: string; full_name_ar: string; full_name_en: string; role_label_ar: string; role_label_en: string }>>([]);
  const [roles, setRoles] = useState<Array<{ id: string; label_ar: string; label_en: string }>>([]);
  const [newUser, setNewUser] = useState({ username: '', password: '', fullNameAr: '', fullNameEn: '', roleId: 'role_reception' });
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });
  const [logs, setLogs] = useState<AuditLog[]>([]);

  // Explicit confirmation modal for restore/delete (mandatory for local & Google Drive mutations!)
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    danger?: boolean;
    confirmLabel: string;
    onRun: () => Promise<void>;
  } | null>(null);

  // Danger Zone: Wipe Entire Database
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipePassword, setWipePassword] = useState('');
  const [wipeConfirmText, setWipeConfirmText] = useState('');
  const [wipeDownloadBackup, setWipeDownloadBackup] = useState(true);
  const [wipeBusy, setWipeBusy] = useState(false);

  // Stress Test & Benchmark (70,000 patients + invoices + prescriptions)
  const [dbStats, setDbStats] = useState<{
    patients: number;
    invoices: number;
    prescriptions: number;
    stressPatients: number;
    stressInvoices: number;
    stressPrescriptions: number;
    dbSizeMb: number;
  } | null>(null);
  const [stressBusy, setStressBusy] = useState<'seed' | 'clear' | null>(null);
  const [stressResult, setStressResult] = useState<{
    inserted: { patients: number; invoices: number; prescriptions: number; totalRecords: number };
    elapsedMs: number;
    rowsPerSecond: number;
    dbSizeMb: number;
    timings: {
      dashboardQueryMs: number;
      patientListMs: number;
      patientSearchMs: number;
      patientDossierMs: number;
      invoiceSummaryMs: number;
    };
  } | null>(null);

  const isAdmin = user.roleName === 'Admin';
  const folderName = form.google_drive_folder_name || 'DR MAYSAM Backups';

  useEffect(() => {
    setForm(clinicSettings);
  }, [clinicSettings]);

  useEffect(() => {
    setDraftPresets(presets);
  }, [presets]);

  useEffect(() => {
    getSavedBackupFolderHandle().then(async (handle) => {
      if (!handle) return;
      setPcHandle(handle);
      const ok = await checkFolderPermission(handle, false);
      setPcFolderPermitted(ok);
    });
  }, []);

  const loadBackups = async () => {
    try {
      const res = await apiFetch<{
        backups: BackupFileEntry[];
        integrity: { ok: boolean; result: string; sizeBytes: number; path: string };
        settings?: { lastAutoBackup?: string; backupsDir?: string };
      }>('/api/backups');
      setLocalBackups(res.backups);
      setIntegrity(res.integrity);
      setLastAutoBackup(res.settings?.lastAutoBackup || '');
      setBackupsDir(res.settings?.backupsDir || '');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const loadDriveList = async () => {
    if (!getGoogleDriveSession().connected) return;
    setDriveBusy(true);
    try {
      const files = await listDriveBackups(folderName);
      setDriveFiles(files);
    } catch (err) {
      setDriveConnected(false);
      onNotify((err as Error).message, 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const loadUsers = async () => {
    if (!isAdmin) return;
    try {
      const res = await apiFetch<{
        users: Array<{ id: string; username: string; full_name_ar: string; full_name_en: string; role_label_ar: string; role_label_en: string }>;
        roles: Array<{ id: string; label_ar: string; label_en: string }>;
      }>('/api/users');
      setStaffUsers(res.users);
      setRoles(res.roles);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const loadAudit = async () => {
    try {
      const res = await apiFetch<{ logs: AuditLog[] }>('/api/audit-logs');
      setLogs(res.logs);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const loadDbStats = async () => {
    if (!isAdmin) return;
    try {
      const res = await apiFetch<{
        patients: number;
        invoices: number;
        prescriptions: number;
        stressPatients: number;
        stressInvoices: number;
        stressPrescriptions: number;
        dbSizeMb: number;
      }>('/api/database/stats');
      setDbStats(res);
    } catch {
      // ignore if user lacks permission
    }
  };

  useEffect(() => {
    if (tab === 'backup') {
      loadBackups();
      loadDbStats();
      if (driveConnected) loadDriveList();
    } else if (tab === 'users') {
      loadUsers();
    } else if (tab === 'audit') {
      loadAudit();
    }
  }, [tab]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ settings: Record<string, string> }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onSettingsUpdated(res.settings);
      if (form.default_language === 'ar' || form.default_language === 'en') {
        onChangeLang(form.default_language);
      }
      onNotify(tr(lang, 'تم حفظ إعدادات العيادة.', 'Clinic settings saved.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleCreateLocalBackup = async () => {
    setBusyBackup(true);
    try {
      const info = await apiFetch<{ filename: string }>('/api/backups/local', { method: 'POST' });
      await loadBackups();
      onNotify(tr(lang, `تم إنشاء نسخة محلية: ${info.filename}`, `Created local backup: ${info.filename}`));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setBusyBackup(false);
    }
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        setConfirmState({
          title: tr(lang, 'استعادة قاعدة البيانات من ملف؟', 'Restore Database from File?'),
          description: tr(
            lang,
            `سيتم استبدال بيانات قاعدة البيانات المحلية الحالية بمحتوى الملف "${file.name}". يُنصح بإنشاء نسخة احتياطية قبل المتابعة.`,
            `This will replace current local database records with "${file.name}". Create a backup first if unsure.`,
          ),
          confirmLabel: tr(lang, 'تأكيد الاستعادة', 'Restore Now'),
          onRun: async () => {
            await apiFetch('/api/backups/restore-json', { method: 'POST', body: JSON.stringify(parsed) });
            loadBackups();
            onNotify(tr(lang, 'تمت استعادة البيانات بنجاح. يُفضّل إعادة تحميل الصفحة.', 'Database restored successfully.'));
          },
        });
      } catch {
        onNotify(tr(lang, 'ملف JSON غير صالح.', 'Invalid JSON backup file.'), 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveSchedule = async () => {
    setBusyBackup(true);
    try {
      const payload = {
        auto_backup_enabled: form.auto_backup_enabled === 'false' ? 'false' : 'true',
        auto_backup_interval_days: String(Math.max(1, Math.min(365, Math.round(Number(form.auto_backup_interval_days || '7') || 7)))),
        auto_backup_keep_count: String(Math.max(1, Math.min(30, Math.round(Number(form.auto_backup_keep_count || '3') || 3)))),
        auto_backup_subfolder: (form.auto_backup_subfolder || 'auto').trim(),
      };
      const res = await apiFetch<{ settings: Record<string, string> }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      onSettingsUpdated(res.settings);
      await loadBackups();
      onNotify(tr(lang, 'تم حفظ جدولة النسخ الاحتياطي التلقائي.', 'Auto-backup schedule saved.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setBusyBackup(false);
    }
  };

  const handleRunAutoNow = async () => {
    setBusyBackup(true);
    try {
      const res = await apiFetch<{ created: boolean; relativePath?: string; prunedFiles?: number }>('/api/backups/run-auto', {
        method: 'POST',
      });
      await loadBackups();
      if (res.created) {
        onNotify(
          tr(
            lang,
            `تم إنشاء نسخة تلقائية: ${res.relativePath} (تم حذف ${res.prunedFiles || 0} ملف قديم).`,
            `Auto-backup created: ${res.relativePath} (${res.prunedFiles || 0} old files pruned).`,
          ),
        );
      }
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setBusyBackup(false);
    }
  };

  const handlePickPcFolder = async () => {
    setPcBusy(true);
    try {
      const handle = await pickBackupFolder();
      setPcHandle(handle);
      setPcFolderPermitted(true);
      onNotify(tr(lang, `تم اختيار مجلد النسخ على حاسوبك: ${handle.name}`, `Selected PC backup folder: ${handle.name}`));
    } catch (err) {
      const msg = (err as Error).message || '';
      if (!msg.toLowerCase().includes('abort')) {
        onNotify(msg || tr(lang, 'تعذر فتح اختيار المجلد في هذا المتصفح.', 'Could not open folder picker.'), 'error');
      }
    } finally {
      setPcBusy(false);
    }
  };

  const handleSaveToPcFolderNow = async () => {
    setPcBusy(true);
    try {
      const snapshot = await apiFetch<Record<string, unknown>>('/api/backups/export-json');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `drmaysam_auto_${stamp}.json`;
      const jsonText = JSON.stringify(snapshot, null, 2);
      const keepCount = Math.max(1, Number(form.auto_backup_keep_count || '3') || 3);

      if (pcHandle) {
        const res = await writeSnapshotToPcFolder(pcHandle, filename, jsonText, {
          keepCount,
          isAuto: true,
          requestPermission: true,
        });
        if (res.written) {
          const nowIso = new Date().toISOString();
          localStorage.setItem('drmaysam_last_pc_auto_backup', nowIso);
          setPcLastBackup(nowIso);
          setPcFolderPermitted(true);
          onNotify(
            tr(
              lang,
              `تم حفظ النسخة في مجلد "${pcHandle.name}" (حُذف ${res.pruned} ملف قديم).`,
              `Saved backup to "${pcHandle.name}" (${res.pruned} old pruned).`,
            ),
          );
          return;
        }
      }
      // Graceful fallback download
      downloadTextFile(filename, jsonText);
      const nowIso = new Date().toISOString();
      localStorage.setItem('drmaysam_last_pc_auto_backup', nowIso);
      setPcLastBackup(nowIso);
      onNotify(tr(lang, 'تم تنزيل النسخة مباشرة إلى مجلد التنزيلات في جهازك.', 'Downloaded backup directly to your PC Downloads folder.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setPcBusy(false);
    }
  };

  const handleSavePresets = async () => {
    setSavingPresets(true);
    try {
      const res = await apiFetch<{ presets: FieldPresetsMap }>('/api/presets', {
        method: 'PUT',
        body: JSON.stringify({ presets: draftPresets }),
      });
      onPresetsUpdated(res.presets);
      onNotify(tr(lang, 'تم حفظ الاختيارات التلقائية بنجاح.', 'Smart presets saved.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSavingPresets(false);
    }
  };

  const handleAddPresetItem = (e: React.FormEvent) => {
    e.preventDefault();
    const val = newPresetText.trim();
    if (!val) return;
    const current = draftPresets[activePresetCat] || [];
    if (current.includes(val)) {
      setNewPresetText('');
      return;
    }
    setDraftPresets({ ...draftPresets, [activePresetCat]: [...current, val] });
    setNewPresetText('');
  };

  const handleRemovePresetItem = (cat: PresetCategoryKey, item: string) => {
    setDraftPresets({
      ...draftPresets,
      [cat]: (draftPresets[cat] || []).filter((x) => x !== item),
    });
  };

  const handleConnectDrive = async (forceSwitch = false) => {
    setDriveBusy(true);
    try {
      const res = forceSwitch ? await switchGoogleDriveAccount() : await connectGoogleDrive();
      const email = res.user.email || '';
      setDriveConnected(true);
      setDriveEmail(email);
      if (email) {
        await apiFetch('/api/auth/drive-preference', {
          method: 'PUT',
          body: JSON.stringify({ driveEmail: email }),
        });
        onUserUpdated({ ...user, driveEmail: email });
      }
      const files = await listDriveBackups(folderName);
      setDriveFiles(files);
      onNotify(tr(lang, `تم ربط حساب Google Drive الخاص بك: ${email}`, `Connected your Google Drive account: ${email}`));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleUploadToDrive = async () => {
    setDriveBusy(true);
    try {
      const snapshot = await apiFetch('/api/backups/export-json?markDrive=true');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const fileName = `DR_MAYSAM_Backup_${stamp}.json`;
      await uploadBackupToDrive(folderName, fileName, snapshot);
      const files = await listDriveBackups(folderName);
      setDriveFiles(files);
      onNotify(tr(lang, `تم رفع النسخة الاحتياطية إلى Google Drive: ${fileName}`, `Uploaded backup to Google Drive: ${fileName}`));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/users', { method: 'POST', body: JSON.stringify(newUser) });
      setNewUser({ username: '', password: '', fullNameAr: '', fullNameEn: '', roleId: 'role_reception' });
      loadUsers();
      onNotify(tr(lang, 'تم إضافة المستخدم بنجاح.', 'Staff account created.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleChangePwd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwdForm) });
      setPwdForm({ currentPassword: '', newPassword: '' });
      onNotify(tr(lang, 'تم تحديث كلمة المرور بنجاح.', 'Password updated successfully.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-1.5 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { k: 'backup', ar: 'النسخ الاحتياطي و Google Drive', en: 'Backup & Google Drive' },
            { k: 'presets', ar: 'الاختيارات التلقائية للنماذج', en: 'Smart Presets' },
            { k: 'rx_catalog', ar: 'الوصفات والأدوية والختم', en: 'Rx Catalog & Stamp' },
            { k: 'clinic', ar: 'بيانات العيادة والطباعة', en: 'Clinic & Print' },
            { k: 'users', ar: 'المستخدمون وكلمة المرور', en: 'Users & Security' },
            { k: 'audit', ar: 'سجل النشاطات', en: 'Audit Logs' },
          ] as const
        ).map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setTab(t.k)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${tab === t.k ? 'bg-[#174A78] text-white' : 'text-[#5B6877] hover:bg-[#F3F5F7]'}`}
          >
            {t[lang]}
          </button>
        ))}
      </div>

      {/* BACKUP & GOOGLE DRIVE */}
      {tab === 'backup' && (
        <div className="space-y-5">
          {/* Scheduled Automatic Backups & Chosen PC Folder */}
          <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-md bg-[#EAF1F8] text-[#174A78] flex items-center justify-center">
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#0F2A5C]">
                    {tr(lang, 'النسخ الاحتياطي التلقائي ومجلد الحاسوب', 'Automatic Scheduled Backups & PC Folder')}
                  </h3>
                  <div className="text-[11px] text-[#5B6877]">
                    {tr(
                      lang,
                      'يُحفظ تلقائياً داخل مجلد السيرفر المحمي وفي مجلد الحاسوب الذي تختاره مع حذف النسخ التلقائية الأقدم فقط.',
                      'Saved automatically to the protected server backup folder and your chosen PC folder, pruning only older auto-backups.',
                    )}
                  </div>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#29323D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_backup_enabled !== 'false'}
                  onChange={(e) => setForm({ ...form, auto_backup_enabled: e.target.checked ? 'true' : 'false' })}
                  className="accent-[#174A78] w-4 h-4"
                />
                <span>{tr(lang, 'تفعيل النسخ التلقائي', 'Enable Auto-Backup')}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#F0F2F5]">
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">
                  {tr(lang, 'المدة بين النسخ (بالأيام)', 'Backup Interval (Days)')}
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    { v: '1', ar: 'يومياً', en: 'Daily' },
                    { v: '7', ar: 'كل 7 أيام', en: 'Every 7d' },
                    { v: '14', ar: 'كل 14 يوم', en: 'Every 14d' },
                    { v: '30', ar: 'كل 30 يوم', en: 'Every 30d' },
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setForm({ ...form, auto_backup_interval_days: opt.v })}
                      className={`px-2 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                        (form.auto_backup_interval_days || '7') === opt.v
                          ? 'bg-[#174A78] text-white border-[#174A78]'
                          : 'bg-[#F8FAFC] text-[#5B6877] border-[#E1E6EC] hover:border-[#C7A76C]'
                      }`}
                    >
                      {opt[lang]}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={form.auto_backup_interval_days || '7'}
                  onChange={(e) => setForm({ ...form, auto_backup_interval_days: e.target.value })}
                  className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono"
                  dir="ltr"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">
                  {tr(lang, 'عدد النسخ التلقائية المحفوظة', 'Auto Copies to Keep')}
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {['2', '3', '4', '5', '10'].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setForm({ ...form, auto_backup_keep_count: cnt })}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded border font-mono cursor-pointer ${
                        (form.auto_backup_keep_count || '3') === cnt
                          ? 'bg-[#174A78] text-white border-[#174A78]'
                          : 'bg-[#F8FAFC] text-[#5B6877] border-[#E1E6EC] hover:border-[#C7A76C]'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={form.auto_backup_keep_count || '3'}
                  onChange={(e) => setForm({ ...form, auto_backup_keep_count: e.target.value })}
                  className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono"
                  dir="ltr"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">
                  {tr(lang, 'المجلد الفرعي داخل الخادم', 'Server Backup Subfolder')}
                </label>
                <input
                  type="text"
                  value={form.auto_backup_subfolder ?? 'auto'}
                  onChange={(e) => setForm({ ...form, auto_backup_subfolder: e.target.value })}
                  placeholder="auto"
                  className="w-full h-9 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono"
                  dir="ltr"
                />
                <div className="mt-1.5 text-[10px] text-[#8A97A8] font-mono truncate" dir="ltr">
                  {backupsDir ? `${backupsDir}/${form.auto_backup_subfolder || ''}` : `data/backups/${form.auto_backup_subfolder || ''}`}
                </div>
                <div className="mt-1 text-[10px] text-[#5B6877]">
                  {tr(lang, 'آخر نسخة تلقائية:', 'Last auto-backup:')}{' '}
                  <span className="font-mono">{lastAutoBackup ? lastAutoBackup.slice(0, 16).replace('T', ' ') : tr(lang, 'لم تُنشأ بعد', 'Never')}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F0F2F5]">
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleSaveSchedule}
                    disabled={busyBackup}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer disabled:opacity-60"
                  >
                    <span>{tr(lang, 'حفظ الجدولة', 'Save Schedule')}</span>
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleRunAutoNow}
                    disabled={busyBackup}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#174A78] text-[#174A78] hover:bg-[#EAF1F8] rounded-md cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyBackup ? 'animate-spin' : ''}`} />
                    <span>{tr(lang, 'تشغيل نسخة تلقائية الآن', 'Run Auto-Backup Now')}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 bg-[#F8FAFC] border border-[#E1E6EC] rounded-md px-3 py-2">
                <FolderOpen className="w-4 h-4 text-[#9A7B40] shrink-0" />
                <div className="text-[11px] text-[#29323D]">
                  <span className="font-medium">{tr(lang, 'مجلد الحاسوب:', 'PC Folder:')}</span>{' '}
                  {pcHandle ? (
                    <span className="font-mono text-[#174A78]">
                      {pcHandle.name} {!pcFolderPermitted && tr(lang, '(يلزم تأكيد الإذن)', '(needs permission)')}
                    </span>
                  ) : (
                    <span className="text-[#8A97A8]">
                      {fsSupported ? tr(lang, 'لم يُختَر بعد', 'Not chosen') : tr(lang, 'تنزيل مباشر (المتصفح لا يدعم ربط المجلد)', 'Direct download fallback')}
                    </span>
                  )}
                  {pcLastBackup && (
                    <span className="ms-2 text-[10px] text-[#8A97A8] font-mono">({pcLastBackup.slice(0, 10)})</span>
                  )}
                </div>
                {fsSupported && (
                  <button
                    type="button"
                    onClick={handlePickPcFolder}
                    disabled={pcBusy}
                    className="px-2.5 py-1 text-[11px] font-medium bg-white border border-[#E1E6EC] hover:border-[#174A78] rounded cursor-pointer"
                  >
                    {pcHandle ? tr(lang, 'تغيير المجلد', 'Change Folder') : tr(lang, 'اختيار مجلد', 'Choose Folder')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveToPcFolderNow}
                  disabled={pcBusy}
                  className="px-2.5 py-1 text-[11px] font-medium bg-[#0F2A5C] text-white rounded cursor-pointer disabled:opacity-60"
                >
                  {pcHandle ? tr(lang, 'حفظ في المجلد الآن', 'Save to Folder Now') : tr(lang, 'تنزيل نسخة للحاسوب', 'Download to PC')}
                </button>
                {pcHandle && (
                  <button
                    type="button"
                    onClick={async () => {
                      await clearSavedBackupFolderHandle();
                      setPcHandle(null);
                      setPcFolderPermitted(false);
                    }}
                    className="p-1 text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                    title={tr(lang, 'إلغاء ربط المجلد', 'Unlink Folder')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Local SQLite Backups */}
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-md bg-[#EAF1F8] text-[#174A78] flex items-center justify-center">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2A5C]">{tr(lang, 'قاعدة البيانات المحلية والنسخ اليدوية', 'Local SQLite Database & Snapshots')}</h3>
                    <div className="text-[11px] text-[#52606D] font-mono">
                      {integrity ? `Integrity: ${integrity.result} · ${(integrity.sizeBytes / 1024).toFixed(1)} KB` : 'SQLite WAL'}
                    </div>
                    {integrity?.path && (
                      <div className="text-[10.5px] text-[#6B7A8C] font-mono break-all mt-0.5" dir="ltr">
                        {integrity.path}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCreateLocalBackup}
                  disabled={busyBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer disabled:opacity-60"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'نسخة يدوية الآن', 'Backup Now')}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F0F2F5]">
                <button
                  type="button"
                  onClick={() => downloadAuthenticatedFile('/api/backups/export-db', `drmaysam_clinic_${new Date().toISOString().slice(0, 10)}.db`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FBF5E8] border border-[#DFC99B] text-[#7A5E29] rounded-md hover:bg-[#F6ECD6] cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'تصدير SQLite (.db)', 'Export SQLite (.db)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadAuthenticatedFile('/api/backups/export-json', `DR_MAYSAM_Snapshot_${new Date().toISOString().slice(0, 10)}.json`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#E1E6EC] rounded-md hover:bg-[#F3F5F7] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'تصدير JSON للحاسوب', 'Download JSON')}</span>
                </button>
                {isAdmin && (
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#E1E6EC] rounded-md hover:bg-[#F3F5F7] cursor-pointer">
                    <span>{tr(lang, 'استعادة من JSON', 'Restore JSON')}</span>
                    <input type="file" accept=".json" className="hidden" onChange={handleImportJsonFile} />
                  </label>
                )}
                <button
                  type="button"
                  onClick={loadBackups}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#2E9D72] hover:underline cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'فحص السلامة', 'Verify Integrity')}</span>
                </button>
              </div>

              <div className="border-t border-[#E1E6EC] pt-3 space-y-2 max-h-[300px] overflow-auto">
                {localBackups.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#5B6877]">
                    {tr(lang, 'لم تُنشأ نسخ احتياطية محلية بعد.', 'No local snapshots created yet.')}
                  </div>
                ) : (
                  localBackups.map((b) => (
                    <div key={b.relativePath} className="flex items-center justify-between gap-2 p-2.5 bg-[#F8FAFC] border border-[#E1E6EC] rounded-md text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-medium text-[#29323D] truncate">{b.filename}</span>
                          {b.isAuto && (
                            <span className="text-[10px] font-medium text-[#174A78] bg-[#EAF1F8] px-1.5 py-0.5 rounded shrink-0">
                              {tr(lang, 'تلقائية', 'Auto')}
                            </span>
                          )}
                          {b.subfolder && (
                            <span className="text-[10px] font-mono text-[#5B6877] bg-[#EEF2F6] px-1.5 py-0.5 rounded shrink-0">
                              {b.subfolder}/
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#8A97A8] font-mono">
                          {(b.sizeBytes / 1024).toFixed(1)} KB · {b.kind.toUpperCase()} · {b.modifiedAt.slice(0, 16).replace('T', ' ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => downloadAuthenticatedFile(`/api/backups/download?path=${encodeURIComponent(b.relativePath)}`, b.filename)}
                          className="p-1.5 text-[#174A78] hover:bg-[#EAF1F8] rounded cursor-pointer"
                          title={tr(lang, 'تحميل', 'Download')}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {isAdmin && b.kind === 'json' && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: tr(lang, 'استعادة هذه النسخة المحلية؟', 'Restore Local Backup?'),
                                description: tr(lang, `سيتم استبدال بيانات العيادة الحالية بالملف ${b.relativePath}.`, `Replace current clinic data with ${b.relativePath}.`),
                                confirmLabel: tr(lang, 'استعادة الآن', 'Restore'),
                                onRun: async () => {
                                  await apiFetch('/api/backups/restore-local', {
                                    method: 'POST',
                                    body: JSON.stringify({ relativePath: b.relativePath }),
                                  });
                                  loadBackups();
                                  onNotify(tr(lang, 'تمت الاستعادة بنجاح.', 'Backup restored.'));
                                },
                              })
                            }
                            className="px-2 py-1 text-[11px] text-[#174A78] hover:underline cursor-pointer"
                          >
                            {tr(lang, 'استعادة', 'Restore')}
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: tr(lang, 'حذف النسخة الاحتياطية؟', 'Delete Local Backup?'),
                                description: tr(lang, `هل تريد حذف الملف ${b.relativePath} نهائياً؟`, `Permanently delete ${b.relativePath}?`),
                                confirmLabel: tr(lang, 'حذف', 'Delete'),
                                onRun: async () => {
                                  await apiFetch(`/api/backups/local?path=${encodeURIComponent(b.relativePath)}`, { method: 'DELETE' });
                                  loadBackups();
                                },
                              })
                            }
                            className="p-1 text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Optional Per-User Google Drive Backup Card */}
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-md bg-[#FBF5E8] text-[#9A7B40] flex items-center justify-center">
                    <Cloud className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2A5C]">
                      {tr(lang, 'Google Drive (اختياري لكل مستخدم)', 'Google Drive Backup (Optional per User)')}
                    </h3>
                    <div className="text-[11px] text-[#5B6877]">
                      {tr(lang, `المجلد المخصص: ${folderName}`, `Dedicated folder: ${folderName}`)}
                    </div>
                  </div>
                </div>
                {driveConnected && (
                  <button
                    type="button"
                    onClick={async () => {
                      await disconnectGoogleDrive();
                      setDriveConnected(false);
                      setDriveEmail(null);
                      setDriveFiles([]);
                      onNotify(tr(lang, 'تم فصل حساب Google Drive.', 'Disconnected Google Drive.'));
                    }}
                    className="text-xs text-[#D9534F] hover:underline cursor-pointer"
                  >
                    {tr(lang, 'فصل الجلسة', 'Disconnect')}
                  </button>
                )}
              </div>

              {user.driveEmail && !driveConnected && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#F8FAFC] border border-[#E1E6EC] rounded-md text-xs">
                  <div>
                    <span className="text-[#5B6877]">{tr(lang, 'الحساب المفضل لحسابك:', 'Saved account for you:')}</span>{' '}
                    <span className="font-mono font-medium text-[#0F2A5C]">{user.driveEmail}</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/auth/drive-preference', {
                        method: 'PUT',
                        body: JSON.stringify({ driveEmail: '' }),
                      });
                      onUserUpdated({ ...user, driveEmail: '' });
                      onNotify(tr(lang, 'تم مسح الحساب المفضل.', 'Cleared saved Google account.'));
                    }}
                    className="text-[11px] text-[#D9534F] hover:underline cursor-pointer"
                  >
                    {tr(lang, 'إزالة', 'Clear')}
                  </button>
                </div>
              )}

              {!driveConnected ? (
                <div className="p-6 bg-[#F8FAFC] border border-[#E1E6EC] rounded-lg flex flex-col items-center text-center gap-3">
                  <p className="text-xs text-[#5B6877] leading-relaxed max-w-sm">
                    {tr(
                      lang,
                      'ربط Google Drive اختياري تماماً وليس إجبارياً. يمكنك اختيار حساب Google الخاص بك لرفع نسخ احتياطية إضافية، وتُحفظ البيانات أساساً في قاعدة البيانات المحلية.',
                      'Connecting Google Drive is completely optional. Each user can pick their own Google account for extra cloud backups while clinic data remains primarily local.',
                    )}
                  </p>
                  <button type="button" onClick={() => handleConnectDrive(false)} disabled={driveBusy} className="gsi-material-button">
                    <div className="gsi-material-button-content-wrapper">
                      <div className="gsi-material-button-icon">
                        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                        </svg>
                      </div>
                      <span>{driveBusy ? 'Connecting...' : tr(lang, 'اختيار حساب Google', 'Choose Google Account')}</span>
                    </div>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0F2F5]">
                    <div className="text-xs text-[#2E9D72] font-medium">
                      {tr(lang, 'متصل:', 'Connected:')} <span className="font-mono text-[#29323D]">{driveEmail}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleConnectDrive(true)}
                        disabled={driveBusy}
                        className="px-2.5 py-1.5 text-[11px] border border-[#E1E6EC] rounded-md hover:bg-[#F3F5F7] cursor-pointer"
                      >
                        {tr(lang, 'تبديل الحساب', 'Switch Account')}
                      </button>
                      <button
                        type="button"
                        onClick={loadDriveList}
                        disabled={driveBusy}
                        className="p-1.5 border border-[#E1E6EC] rounded-md hover:bg-[#F3F5F7] cursor-pointer"
                        title={tr(lang, 'تحديث', 'Refresh')}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${driveBusy ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={handleUploadToDrive}
                        disabled={driveBusy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer disabled:opacity-60"
                      >
                        <CloudUpload className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'رفع نسخة إلى Drive', 'Backup to Drive')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 max-h-[280px] overflow-auto">
                    {driveFiles.length === 0 ? (
                      <div className="py-6 text-center text-xs text-[#5B6877]">
                        {tr(lang, 'لا توجد نسخ احتياطية بعد داخل مجلد Google Drive.', 'No backups stored in Google Drive yet.')}
                      </div>
                    ) : (
                      driveFiles.map((f) => (
                        <div key={f.id} className="flex items-center justify-between gap-2 p-2.5 bg-[#F8FAFC] border border-[#E1E6EC] rounded-md text-xs">
                          <div className="min-w-0">
                            <div className="font-mono text-[11px] font-medium text-[#29323D] truncate">{f.name}</div>
                            <div className="text-[10px] text-[#8A97A8] font-mono">
                              {f.size ? `${(Number(f.size) / 1024).toFixed(1)} KB · ` : ''}{f.modifiedTime.slice(0, 16).replace('T', ' ')}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    title: tr(lang, 'استعادة نسخة من Google Drive؟', 'Restore Backup from Google Drive?'),
                                    description: tr(lang, `سيتم تحميل "${f.name}" من Google Drive واستبدال قاعدة البيانات المحلية الحالية به.`, `This will download "${f.name}" from Google Drive and replace current local clinic data.`),
                                    confirmLabel: tr(lang, 'استعادة الآن', 'Restore'),
                                    onRun: async () => {
                                      const snapshot = await downloadDriveBackup(f.id);
                                      await apiFetch('/api/backups/restore-json', { method: 'POST', body: JSON.stringify(snapshot) });
                                      loadBackups();
                                      onNotify(tr(lang, 'تمت الاستعادة من Google Drive بنجاح.', 'Restored successfully from Google Drive.'));
                                    },
                                  })
                                }
                                className="text-[11px] font-medium text-[#174A78] hover:underline cursor-pointer"
                              >
                                {tr(lang, 'استعادة', 'Restore')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  title: tr(lang, 'حذف النسخة من Google Drive؟', 'Delete File from Google Drive?'),
                                  description: tr(lang, `سيتم حذف الملف "${f.name}" من حساب Google Drive نهائياً.`, `Permanently delete "${f.name}" from Google Drive?`),
                                  confirmLabel: tr(lang, 'حذف نهائي', 'Delete'),
                                  onRun: async () => {
                                    await deleteDriveBackup(f.id);
                                    await loadDriveList();
                                    onNotify(tr(lang, 'تم حذف الملف من Google Drive.', 'Deleted from Google Drive.'));
                                  },
                                })
                              }
                              className="p-1 text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* STRESS TEST & SPEED BENCHMARK (Admin only) */}
          {isAdmin && (
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3 max-w-2xl">
                  <div className="w-10 h-10 rounded-lg bg-[#EBF2F8] text-[#174A78] flex items-center justify-center shrink-0">
                    <Gauge className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2A5C]">
                      {tr(lang, 'فحص التحمل والسرعة (70,000 سجل)', 'Stress Test & Speed Benchmark (70,000 Records)')}
                    </h3>
                    <p className="text-xs text-[#5B6877] mt-1 leading-relaxed">
                      {tr(
                        lang,
                        'يضيف 70,000 مريض و70,000 فاتورة و70,000 وصفة طبية (إجمالي 210,000 سجل) في دفعة واحدة لقياس سرعة قاعدة البيانات والبحث والتنقل. يتم وسم بيانات الاختبار تلقائياً لتتمكن من حذفها وحدها لاحقاً دون المساس ببياناتك الحقيقية.',
                        'Inserts 70,000 patients, 70,000 invoices, and 70,000 prescriptions (210,000 total rows) in a single transaction to benchmark database speed and UI responsiveness. Test records are isolated so they can be cleared without touching real clinic data.',
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={stressBusy !== null}
                    onClick={() =>
                      setConfirmState({
                        title: tr(lang, 'إضافة 70,000 مريض وفاتورة ووصفة؟', 'Insert 70,000 patients, invoices & prescriptions?'),
                        description: tr(
                          lang,
                          'سيتم إضافة 210,000 سجل اختباري (70,000 لكل نوع) داخل قاعدة البيانات وقياس سرعة الاستعلامات مباشرة. يمكنك حذفها لاحقاً بزر «حذف بيانات الاختبار فقط».',
                          'This will insert 210,000 test records (70,000 of each type) and measure live query speeds. You can remove them afterward with one click.',
                        ),
                        confirmLabel: tr(lang, 'بدء فحص التحمل (70,000)', 'Run Stress Test (70,000)'),
                        danger: false,
                        onRun: async () => {
                          setStressBusy('seed');
                          try {
                            const res = await apiFetch<{
                              inserted: { patients: number; invoices: number; prescriptions: number; totalRecords: number };
                              elapsedMs: number;
                              rowsPerSecond: number;
                              dbSizeMb: number;
                              timings: {
                                dashboardQueryMs: number;
                                patientListMs: number;
                                patientSearchMs: number;
                                patientDossierMs: number;
                                invoiceSummaryMs: number;
                              };
                              totals: {
                                patients: number;
                                invoices: number;
                                prescriptions: number;
                                stressPatients: number;
                                stressInvoices: number;
                                stressPrescriptions: number;
                                dbSizeMb: number;
                              };
                            }>('/api/database/stress-seed', {
                              method: 'POST',
                              body: JSON.stringify({ count: 70000 }),
                            });
                            setStressResult({
                              inserted: res.inserted,
                              elapsedMs: res.elapsedMs,
                              rowsPerSecond: res.rowsPerSecond,
                              dbSizeMb: res.dbSizeMb,
                              timings: res.timings,
                            });
                            setDbStats(res.totals);
                            loadBackups();
                            onNotify(
                              tr(
                                lang,
                                `تمت إضافة ${res.inserted.totalRecords.toLocaleString()} سجل خلال ${(res.elapsedMs / 1000).toFixed(2)} ثانية (${res.rowsPerSecond.toLocaleString()} سجل/ثانية).`,
                                `Inserted ${res.inserted.totalRecords.toLocaleString()} rows in ${(res.elapsedMs / 1000).toFixed(2)}s (${res.rowsPerSecond.toLocaleString()} rows/s).`,
                              ),
                            );
                          } finally {
                            setStressBusy(null);
                          }
                        },
                      })
                    }
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-[#174A78] hover:bg-[#123A5E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Gauge className={`w-4 h-4 ${stressBusy === 'seed' ? 'animate-spin' : ''}`} />
                    <span>
                      {stressBusy === 'seed'
                        ? tr(lang, 'جاري إضافة 70,000 سجل...', 'Seeding 70,000 records...')
                        : tr(lang, 'إضافة 70,000 مريض وفاتورة ووصفة', 'Seed 70,000 Patients, Invoices & Rx')}
                    </span>
                  </button>
                  {dbStats && (dbStats.stressPatients > 0 || dbStats.stressInvoices > 0 || dbStats.stressPrescriptions > 0) && (
                    <button
                      type="button"
                      disabled={stressBusy !== null}
                      onClick={() =>
                        setConfirmState({
                          title: tr(lang, 'حذف بيانات اختبار التحمل فقط؟', 'Delete stress-test records only?'),
                          description: tr(
                            lang,
                            `سيتم حذف ${dbStats.stressPatients.toLocaleString()} مريض و${dbStats.stressInvoices.toLocaleString()} فاتورة و${dbStats.stressPrescriptions.toLocaleString()} وصفة اختبارية فقط دون حذف بيانات العيادة الحقيقية.`,
                            `Removes ${dbStats.stressPatients.toLocaleString()} test patients, ${dbStats.stressInvoices.toLocaleString()} test invoices, and ${dbStats.stressPrescriptions.toLocaleString()} test prescriptions without touching real clinic data.`,
                          ),
                          confirmLabel: tr(lang, 'حذف بيانات الاختبار', 'Clear Test Data'),
                          danger: true,
                          onRun: async () => {
                            setStressBusy('clear');
                            try {
                              const res = await apiFetch<{
                                elapsedMs: number;
                                deleted: { patients: number; invoices: number; prescriptions: number };
                                totals: {
                                  patients: number;
                                  invoices: number;
                                  prescriptions: number;
                                  stressPatients: number;
                                  stressInvoices: number;
                                  stressPrescriptions: number;
                                  dbSizeMb: number;
                                };
                              }>('/api/database/stress-clear', { method: 'POST' });
                              setDbStats(res.totals);
                              setStressResult(null);
                              loadBackups();
                              onNotify(
                                tr(
                                  lang,
                                  `تم حذف بيانات الاختبار خلال ${(res.elapsedMs / 1000).toFixed(2)} ثانية.`,
                                  `Cleared test records in ${(res.elapsedMs / 1000).toFixed(2)}s.`,
                                ),
                              );
                            } finally {
                              setStressBusy(null);
                            }
                          },
                        })
                      }
                      className="inline-flex items-center gap-2 h-10 px-4 rounded-md border border-[#F5C5C3] bg-[#FCECEB] hover:bg-[#F9DCDC] disabled:opacity-60 text-[#8E2D2A] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>
                        {stressBusy === 'clear'
                          ? tr(lang, 'جاري حذف الاختبار...', 'Clearing test data...')
                          : tr(lang, 'حذف بيانات الاختبار فقط', 'Clear Test Data Only')}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {dbStats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#E1E6EC]">
                  <div className="p-3 rounded-md bg-[#F8FAFC] border border-[#E1E6EC]">
                    <div className="text-[11px] text-[#5B6877]">{tr(lang, 'إجمالي المرضى', 'Total Patients')}</div>
                    <div className="text-base font-bold font-mono text-[#0F2A5C] tabular-nums mt-0.5">
                      {dbStats.patients.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-md bg-[#F8FAFC] border border-[#E1E6EC]">
                    <div className="text-[11px] text-[#5B6877]">{tr(lang, 'إجمالي الفواتير', 'Total Invoices')}</div>
                    <div className="text-base font-bold font-mono text-[#0F2A5C] tabular-nums mt-0.5">
                      {dbStats.invoices.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-md bg-[#F8FAFC] border border-[#E1E6EC]">
                    <div className="text-[11px] text-[#5B6877]">{tr(lang, 'إجمالي الوصفات', 'Total Prescriptions')}</div>
                    <div className="text-base font-bold font-mono text-[#0F2A5C] tabular-nums mt-0.5">
                      {dbStats.prescriptions.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-md bg-[#F8FAFC] border border-[#E1E6EC]">
                    <div className="text-[11px] text-[#5B6877]">{tr(lang, 'حجم قاعدة البيانات', 'Database Size')}</div>
                    <div className="text-base font-bold font-mono text-[#174A78] tabular-nums mt-0.5" dir="ltr">
                      {dbStats.dbSizeMb.toFixed(2)} MB
                    </div>
                  </div>
                </div>
              )}

              {stressResult && (
                <div className="rounded-md border border-[#CBE5DA] bg-[#F2FBF7] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#1B6E4E]">
                      {tr(lang, 'نتائج فحص السرعة والتحمل', 'Live Benchmark Results')}
                    </span>
                    <span className="font-mono font-semibold text-[#1B6E4E] tabular-nums" dir="ltr">
                      {stressResult.inserted.totalRecords.toLocaleString()} rows · {(stressResult.elapsedMs / 1000).toFixed(2)}s · {stressResult.rowsPerSecond.toLocaleString()} rows/s · {stressResult.dbSizeMb.toFixed(2)} MB
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                    <div className="bg-white rounded border border-[#DCECE5] p-2">
                      <div className="text-[#5B6877]">{tr(lang, 'إحصاءات لوحة التحكم', 'Dashboard SQL')}</div>
                      <div className="font-mono font-bold text-[#0F2A5C] mt-0.5 tabular-nums" dir="ltr">{stressResult.timings.dashboardQueryMs} ms</div>
                    </div>
                    <div className="bg-white rounded border border-[#DCECE5] p-2">
                      <div className="text-[#5B6877]">{tr(lang, 'قائمة 100 مريض', 'List 100 Patients')}</div>
                      <div className="font-mono font-bold text-[#0F2A5C] mt-0.5 tabular-nums" dir="ltr">{stressResult.timings.patientListMs} ms</div>
                    </div>
                    <div className="bg-white rounded border border-[#DCECE5] p-2">
                      <div className="text-[#5B6877]">{tr(lang, 'بحث بالاسم/الهاتف', 'Patient Search')}</div>
                      <div className="font-mono font-bold text-[#0F2A5C] mt-0.5 tabular-nums" dir="ltr">{stressResult.timings.patientSearchMs} ms</div>
                    </div>
                    <div className="bg-white rounded border border-[#DCECE5] p-2">
                      <div className="text-[#5B6877]">{tr(lang, 'فتح ملف مريض كامل', 'Open Patient Dossier')}</div>
                      <div className="font-mono font-bold text-[#0F2A5C] mt-0.5 tabular-nums" dir="ltr">{stressResult.timings.patientDossierMs} ms</div>
                    </div>
                    <div className="bg-white rounded border border-[#DCECE5] p-2">
                      <div className="text-[#5B6877]">{tr(lang, 'أحدث 150 فاتورة', 'Latest 150 Invoices')}</div>
                      <div className="font-mono font-bold text-[#0F2A5C] mt-0.5 tabular-nums" dir="ltr">{stressResult.timings.invoiceSummaryMs} ms</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* DANGER ZONE: DELETE ENTIRE DATABASE (Admin only) */}
          {isAdmin && (
            <div className="bg-white rounded-lg border border-[#F5C5C3] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3 max-w-2xl">
                <div className="w-10 h-10 rounded-lg bg-[#FCECEB] text-[#D9534F] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#8E2D2A]">
                    {tr(lang, 'منطقة الخطر — حذف قاعدة البيانات كاملة', 'Danger Zone — Delete Entire Database')}
                  </h3>
                  <p className="text-xs text-[#5B6877] mt-1 leading-relaxed">
                    {tr(
                      lang,
                      'يحذف جميع المرضى والمواعيد والعلاجات والفواتير والدفعات والمصروفات والمخزون والمرفقات والحسابات المسجلة، ويعيد التطبيق إلى شاشة إعداد حساب المالك الأول مع بقاء قائمة الخدمات الأساسية القابلة للتعديل فقط.',
                      'Deletes all patients, appointments, treatments, invoices, payments, expenses, inventory, attachments, and user accounts, then returns to first-run owner setup while keeping only the editable service catalog.',
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWipePassword('');
                  setWipeConfirmText('');
                  setWipeDownloadBackup(true);
                  setWipeOpen(true);
                }}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-[#D9534F] hover:bg-[#B63E3A] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                <span>{tr(lang, 'حذف قاعدة البيانات كاملة', 'Delete Entire Database')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* SMART FIELD PRESETS */}
      {tab === 'presets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white rounded-lg border border-[#E1E6EC] p-3 space-y-1 max-h-[560px] overflow-auto">
            {PRESET_CATEGORY_META.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActivePresetCat(cat.key)}
                className={`w-full text-start px-3 py-2.5 rounded-md text-xs transition-colors cursor-pointer ${
                  activePresetCat === cat.key
                    ? 'bg-[#EAF1F8] text-[#0F2A5C] font-semibold border border-[#C6D8EC]'
                    : 'text-[#5B6877] hover:bg-[#F3F5F7] border border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span>{cat[lang]}</span>
                  <span className="font-mono text-[10px] text-[#8A97A8]">{(draftPresets[cat.key] || []).length}</span>
                </div>
                <div className="text-[10px] font-normal text-[#8A97A8] mt-0.5">
                  {lang === 'ar' ? cat.descriptionAr : cat.descriptionEn}
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
            {(() => {
              const meta = PRESET_CATEGORY_META.find((m) => m.key === activePresetCat)!;
              const items = draftPresets[activePresetCat] || [];
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E1E6EC]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-md bg-[#FBF5E8] text-[#9A7B40] flex items-center justify-center">
                        <SlidersHorizontal className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-[#0F2A5C]">{meta[lang]}</h3>
                        <div className="text-[11px] text-[#5B6877]">
                          {lang === 'ar' ? meta.descriptionAr : meta.descriptionEn}
                        </div>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftPresets({
                              ...draftPresets,
                              [activePresetCat]: [...DEFAULT_FIELD_PRESETS[activePresetCat]],
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#E1E6EC] rounded-md hover:bg-[#F3F5F7] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'استعادة الافتراضي', 'Reset Category')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSavePresets}
                          disabled={savingPresets}
                          className="px-4 py-1.5 text-xs font-semibold bg-[#174A78] text-white rounded-md cursor-pointer disabled:opacity-60"
                        >
                          {savingPresets ? tr(lang, 'جاري الحفظ...', 'Saving...') : tr(lang, 'حفظ التعديلات', 'Save Changes')}
                        </button>
                      </div>
                    )}
                  </div>

                  {!isAdmin && (
                    <div className="px-3 py-2 text-xs text-[#5B6877] bg-[#F8FAFC] border border-[#E1E6EC] rounded-md">
                      {tr(lang, 'عرض فقط — تعديل الاختيارات التلقائية متاح لمدير النظام.', 'Read-only — editing presets requires Admin privileges.')}
                    </div>
                  )}

                  {isAdmin && (
                    <form onSubmit={handleAddPresetItem} className="flex gap-2">
                      <input
                        value={newPresetText}
                        onChange={(e) => setNewPresetText(e.target.value)}
                        placeholder={tr(lang, 'أضف خياراً جديداً لهذه القائمة...', 'Add a new quick-select option...')}
                        className="flex-1 h-9 px-3 rounded-md border border-[#E1E6EC] text-xs"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-3.5 h-9 text-xs font-medium bg-[#0F2A5C] text-white rounded-md cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'إضافة', 'Add')}</span>
                      </button>
                    </form>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    {items.length === 0 ? (
                      <div className="text-xs text-[#8A97A8] py-4">{tr(lang, 'لا توجد خيارات في هذه الفئة.', 'No options in this category.')}</div>
                    ) : (
                      items.map((item) => (
                        <div
                          key={item}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E1E6EC] bg-[#F8FAFC] text-xs text-[#29323D]"
                        >
                          <span>{item}</span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleRemovePresetItem(activePresetCat, item)}
                              className="text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                              title={tr(lang, 'حذف الخيار', 'Remove option')}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* CLINIC & PRINT SETTINGS */}
      {/* RX CATALOG, BUNDLES, SIGNATURE & STAMP */}
      {tab === 'rx_catalog' && (
        <RxCatalogSettingsTab
          lang={lang}
          isAdmin={isAdmin}
          clinicSettings={clinicSettings}
          onSettingsUpdated={onSettingsUpdated}
          onNotify={onNotify}
        />
      )}

      {tab === 'clinic' && (
        <form onSubmit={handleSaveSettings} className="bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-4 max-w-3xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'اسم العيادة (عربي)', 'Clinic Name (AR)')}</label>
              <input value={form.clinic_name_ar || ''} onChange={(e) => setForm({ ...form, clinic_name_ar: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'اسم العيادة (إنجليزي)', 'Clinic Name (EN)')}</label>
              <input value={form.clinic_name_en || ''} onChange={(e) => setForm({ ...form, clinic_name_en: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" dir="ltr" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الهاتف', 'Phone')}</label>
              <input value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" dir="ltr" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'مقاس الطباعة الافتراضي', 'Default Print Format')}</label>
              <select value={form.default_print_format || 'A4'} onChange={(e) => setForm({ ...form, default_print_format: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
                <option value="A4">A4</option>
                <option value="A5">A5</option>
                <option value="80mm">80mm Thermal</option>
                <option value="58mm">58mm Thermal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'سعر صرف EUR مقابل 1 USD', 'EUR per 1 USD')}</label>
              <input value={form.rate_eur || '0.92'} onChange={(e) => setForm({ ...form, rate_eur: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm font-mono" dir="ltr" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'سعر صرف SYP مقابل 1 USD', 'SYP per 1 USD')}</label>
              <input value={form.rate_syp || '11500'} onChange={(e) => setForm({ ...form, rate_syp: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm font-mono" dir="ltr" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'اللغة الافتراضية', 'Default Language')}</label>
              <select value={form.default_language || 'ar'} onChange={(e) => setForm({ ...form, default_language: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
                <option value="ar">العربية (RTL)</option>
                <option value="en">English (LTR)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'اسم مجلد Google Drive', 'Google Drive Folder')}</label>
              <input value={form.google_drive_folder_name || 'DR MAYSAM Backups'} onChange={(e) => setForm({ ...form, google_drive_folder_name: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" dir="ltr" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'العنوان (عربي)', 'Address (AR)')}</label>
              <input value={form.address_ar || ''} onChange={(e) => setForm({ ...form, address_ar: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            </div>

            <div className="md:col-span-2 pt-3 border-t border-[#E1E6EC] space-y-3">
              <div>
                <h4 className="text-sm font-bold text-[#0F2A5C]">
                  {tr(lang, 'قاعدة تسعير المعاينة والمراجعة التلقائية', 'Consultation vs Follow-up Pricing Rule')}
                </h4>
                <p className="text-xs text-[#5B6877] mt-0.5">
                  {tr(
                    lang,
                    'إذا حضر المريض بعد أكثر من عدد الأيام المحدد (أو في أول زيارة) يُصنَّف تلقائياً كمعاينة، وإذا حضر خلال المدة أو أقل يُصنَّف كمراجعة بالسعر المحدد.',
                    'Visits after more than the threshold days (or first visit) are classified as a Consultation; visits within the threshold are classified as a Follow-up.',
                  )}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5B6877] mb-1">
                    {tr(lang, 'المدة الفاصلة (يوم)', 'Threshold (Days)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={form.visit_threshold_days ?? '20'}
                    onChange={(e) => setForm({ ...form, visit_threshold_days: e.target.value })}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm font-mono tabular-nums"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6877] mb-1">
                    {tr(lang, 'سعر المعاينة (USD)', 'Consultation Price (USD)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={form.consultation_price_usd ?? '15'}
                    onChange={(e) => setForm({ ...form, consultation_price_usd: e.target.value })}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm font-mono tabular-nums"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5B6877] mb-1">
                    {tr(lang, 'سعر المراجعة (USD)', 'Follow-up Price (USD)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={form.followup_price_usd ?? '0'}
                    onChange={(e) => setForm({ ...form, followup_price_usd: e.target.value })}
                    className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm font-mono tabular-nums"
                    dir="ltr"
                  />
                </div>
              </div>
            </div>
          </div>
          {isAdmin && (
            <button type="submit" className="px-5 py-2.5 bg-[#174A78] text-white text-sm font-medium rounded-md cursor-pointer">
              {tr(lang, 'حفظ الإعدادات', 'Save Settings')}
            </button>
          )}
        </form>
      )}

      {/* USERS & PASSWORD */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleChangePwd} className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F2A5C]">{tr(lang, 'تغيير كلمة المرور لحسابك', 'Change Your Password')}</h3>
            <input type="password" required placeholder={tr(lang, 'كلمة المرور الحالية', 'Current password')} value={pwdForm.currentPassword} onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <input type="password" required minLength={8} placeholder={tr(lang, 'كلمة المرور الجديدة (8 أحرف على الأقل)', 'New password (min 8 chars)')} value={pwdForm.newPassword} onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <button type="submit" className="px-4 py-2 bg-[#174A78] text-white text-xs font-medium rounded-md cursor-pointer">
              {tr(lang, 'تحديث كلمة المرور', 'Update Password')}
            </button>
          </form>

          {isAdmin && (
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0F2A5C]">{tr(lang, 'المستخدمون والصلاحيات', 'Staff Users & Roles')}</h3>
              <div className="space-y-2 text-xs">
                {staffUsers.map((u) => (
                  <div key={u.id} className="flex justify-between items-center p-2.5 bg-[#F8FAFC] border border-[#E1E6EC] rounded-md">
                    <div>
                      <div className="font-semibold text-[#29323D]">{lang === 'ar' ? u.full_name_ar : u.full_name_en}</div>
                      <div className="font-mono text-[#5B6877]">{u.username}</div>
                    </div>
                    <span className="text-[#174A78] font-medium">{lang === 'ar' ? u.role_label_ar : u.role_label_en}</span>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddUser} className="pt-3 border-t border-[#E1E6EC] space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="username" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs" dir="ltr" />
                  <input required type="password" minLength={8} placeholder="password (8+)" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs" dir="ltr" />
                  <input required placeholder={tr(lang, 'الاسم بالعربية', 'Full Name AR')} value={newUser.fullNameAr} onChange={(e) => setNewUser({ ...newUser, fullNameAr: e.target.value })} className="h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs" />
                  <input required placeholder={tr(lang, 'الاسم بالإنجليزية', 'Full Name EN')} value={newUser.fullNameEn} onChange={(e) => setNewUser({ ...newUser, fullNameEn: e.target.value })} className="h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs" />
                </div>
                <div className="flex gap-2">
                  <select value={newUser.roleId} onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })} className="flex-1 h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs">
                    {roles.map((r) => <option key={r.id} value={r.id}>{lang === 'ar' ? r.label_ar : r.label_en}</option>)}
                  </select>
                  <button type="submit" className="px-4 h-9 bg-[#174A78] text-white text-xs font-medium rounded-md cursor-pointer">
                    {tr(lang, 'إضافة', 'Add User')}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الوقت', 'Time')}</th>
                <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المستخدم', 'User')}</th>
                <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الإجراء', 'Action')}</th>
                <th className={`py-2.5 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التفاصيل', 'Details')}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b border-[#F0F2F5] last:border-b-0">
                  <td className="py-2.5 px-4 font-mono text-[11px] text-[#5B6877]" dir="ltr">{l.created_at.slice(0, 16).replace('T', ' ')}</td>
                  <td className="py-2.5 px-4 font-medium">{l.user_name}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-[#174A78]">{l.action}</td>
                  <td className="py-2.5 px-4 text-[#5B6877]">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        lang={lang}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger ?? true}
        onConfirm={async () => {
          if (!confirmState) return;
          const fn = confirmState.onRun;
          setConfirmState(null);
          try {
            await fn();
          } catch (err) {
            onNotify((err as Error).message, 'error');
          }
        }}
        onCancel={() => setConfirmState(null)}
      />

      {/* 3-Step Wipe Entire Database Modal */}
      {wipeOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/55 flex items-center justify-center p-4">
          <form
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            onSubmit={async (e) => {
              e.preventDefault();
              setWipeBusy(true);
              try {
                if (wipeDownloadBackup) {
                  try {
                    const snap = await apiFetch<Record<string, unknown>>('/api/backups/export-json');
                    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
                    downloadTextFile(`drmaysam_pre_wipe_${stamp}.json`, JSON.stringify(snap, null, 2));
                  } catch {
                    // Proceed only if user explicitly confirmed; still notify
                  }
                }
                await apiFetch('/api/database/wipe', {
                  method: 'POST',
                  body: JSON.stringify({
                    currentPassword: wipePassword,
                    confirmText: wipeConfirmText.trim(),
                    preserveLang: lang,
                  }),
                });
                localStorage.removeItem('drmaysam_remember_user');
                setWipeOpen(false);
                if (onDatabaseWiped) {
                  onDatabaseWiped();
                } else {
                  onNotify(tr(lang, 'تم حذف قاعدة البيانات بالكامل.', 'Entire database deleted.'));
                }
              } catch (err) {
                onNotify((err as Error).message, 'error');
              } finally {
                setWipeBusy(false);
              }
            }}
            className="w-full max-w-lg bg-white rounded-lg border border-[#F5C5C3] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#FCECEB] text-[#D9534F] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#8E2D2A]">
                  {tr(lang, 'تأكيد حذف قاعدة البيانات بالكامل', 'Confirm Complete Database Wipe')}
                </h3>
                <p className="text-xs text-[#5B6877] mt-1">
                  {tr(
                    lang,
                    'هذا الإجراء نهائي ولا يمكن التراجع عنه إلا إذا احتفظت بنسخة احتياطية مسبقة.',
                    'This action is irreversible unless you keep a backup beforehand.',
                  )}
                </p>
              </div>
            </div>

            <label className="flex items-center gap-2.5 p-3 rounded-md bg-[#F8FAFC] border border-[#E1E6EC] text-xs text-[#29323D] cursor-pointer">
              <input
                type="checkbox"
                checked={wipeDownloadBackup}
                onChange={(e) => setWipeDownloadBackup(e.target.checked)}
                className="rounded border-[#C8D1DC] text-[#174A78]"
              />
              <span>
                {tr(
                  lang,
                  'تنزيل نسخة احتياطية (JSON) تلقائياً على جهازي قبل الحذف',
                  'Automatically download a JSON safety backup before wiping',
                )}
              </span>
            </label>

            <div>
              <label className="block text-xs font-medium text-[#29323D] mb-1">
                {tr(lang, 'كلمة مرور المدير الحالية *', 'Current Admin Password *')}
              </label>
              <input
                type="password"
                required
                dir="ltr"
                value={wipePassword}
                onChange={(e) => setWipePassword(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#29323D] mb-1">
                {tr(lang, 'اكتب عبارة التأكيد: حذف الكل', 'Type confirmation phrase: DELETE ALL')}
              </label>
              <input
                type="text"
                required
                value={wipeConfirmText}
                onChange={(e) => setWipeConfirmText(e.target.value)}
                placeholder={tr(lang, 'حذف الكل', 'DELETE ALL')}
                className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F0F2F5]">
              <button
                type="button"
                disabled={wipeBusy}
                onClick={() => setWipeOpen(false)}
                className="h-9 px-4 rounded-md border border-[#E1E6EC] text-xs font-medium text-[#29323D] hover:bg-[#F3F5F7] cursor-pointer"
              >
                {tr(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={wipeBusy}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md bg-[#D9534F] hover:bg-[#B63E3A] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {wipeBusy
                    ? tr(lang, 'جاري مسح البيانات...', 'Wiping database...')
                    : tr(lang, 'تأكيد الحذف النهائي', 'Wipe Everything')}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
