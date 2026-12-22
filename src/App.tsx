import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Calendar,
  ClipboardList,
  FileSignature,
  FlaskConical,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  Stethoscope,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AppointmentsView } from './components/AppointmentsView';
import { DashboardView } from './components/DashboardView';
import { FinanceView } from './components/FinanceView';
import { InventoryView } from './components/InventoryView';
import { LabOrdersView } from './components/LabOrdersView';
import { LoginScreen } from './components/LoginScreen';
import { OdontogramView } from './components/OdontogramView';
import { PatientsView } from './components/PatientsView';
import { PrescriptionsView } from './components/PrescriptionsView';
import { PrintStudioModal } from './components/PrintStudioModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ToothMark } from './components/ToothLogo';
import { SplashScreen } from './components/SplashScreen';
import { TreatmentPlansView } from './components/TreatmentPlansView';
import { TreatmentsView } from './components/TreatmentsView';
import { DEFAULT_FIELD_PRESETS, type FieldPresetsMap } from '../shared/presets';
import { apiFetch, setSessionToken, setUnauthorizedHandler } from './lib/api';
import { NAV_LABELS, tr } from './lib/i18n';
import { checkFolderPermission, getSavedBackupFolderHandle, writeSnapshotToPcFolder } from './lib/pcBackupFolder';
import type { AuthUser, Lang, NavModule, Patient, PrintDocPayload } from './types';

const NAV_ITEMS: Array<{ key: NavModule; icon: typeof LayoutDashboard }> = [
  { key: 'dashboard', icon: LayoutDashboard },
  { key: 'patients', icon: Users },
  { key: 'appointments', icon: Calendar },
  { key: 'odontogram', icon: Activity },
  { key: 'treatments', icon: Stethoscope },
  { key: 'plans', icon: ClipboardList },
  { key: 'lab_orders', icon: FlaskConical },
  { key: 'prescriptions', icon: FileSignature },
  { key: 'finance', icon: Wallet },
  { key: 'inventory', icon: Package },
  { key: 'reports', icon: BarChart3 },
  { key: 'settings', icon: Settings },
];

export default function App() {
  const [stage, setStage] = useState<'splash' | 'login' | 'app'>('splash');
  const [lang, setLang] = useState<Lang>('ar');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeNav, setActiveNav] = useState<NavModule>('dashboard');
  const [mobileMenu, setMobileMenu] = useState(false);

  const [clinicSettings, setClinicSettings] = useState<Record<string, string>>({ version: '1.3.0' });
  const [presets, setPresets] = useState<FieldPresetsMap>(DEFAULT_FIELD_PRESETS);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocPayload | null>(null);

  // Global search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    patients: Array<{ id: string; patient_code: string; full_name: string; phone: string }>;
    invoices: Array<{ id: string; invoice_number: string; patient_name: string; total: number; currency: string }>;
  } | null>(null);

  // Notifications drawer
  const [notifOpen, setNotifOpen] = useState(false);
  const [alerts, setAlerts] = useState<Array<{ title: string; meta: string; nav: NavModule }>>([]);

  // Toast
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    window.setTimeout(() => setToast((cur) => (cur?.msg === msg ? null : cur)), 3400);
  };

  // Sync HTML dir/lang with current language
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setStage('login');
      notify(tr(lang, 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.', 'Session expired. Please sign in again.'), 'error');
    });
  }, [lang]);

  const loadWorkspaceBootstrap = async () => {
    try {
      const [me, pats, dash, presetRes] = await Promise.all([
        apiFetch<{ user: AuthUser; settings: Record<string, string> }>('/api/auth/me'),
        apiFetch<{ patients: Patient[] }>('/api/patients?limit=200'),
        apiFetch<{
          kpis: {
            waitingPatients: number;
            outstandingDebtsUsd: number;
            overdueLabCount?: number;
            readyLabCount?: number;
            overdueInvoicesCount?: number;
          };
          alerts: {
            lowStockItems: Array<{ name: string; quantity: number }>;
            expiringItems: Array<{ name: string; expiry_date: string }>;
            overdueLabCount?: number;
            readyLabCount?: number;
          };
        }>('/api/dashboard'),
        apiFetch<{ presets: FieldPresetsMap }>('/api/presets').catch(() => ({ presets: DEFAULT_FIELD_PRESETS })),
      ]);
      setClinicSettings(me.settings);
      setPresets(presetRes.presets);
      setUser(me.user);
      setPatients(pats.patients);

      // Silent PC-folder auto-backup only if user already granted folder permission & interval elapsed
      if (me.settings.auto_backup_enabled !== 'false') {
        const intervalDays = Math.max(1, Number(me.settings.auto_backup_interval_days || '7') || 7);
        const keepCount = Math.max(1, Number(me.settings.auto_backup_keep_count || '3') || 3);
        const lastPc = localStorage.getItem('drmaysam_last_pc_auto_backup') || '';
        const lastMs = lastPc ? new Date(lastPc).getTime() : 0;
        const due = !lastMs || Date.now() - lastMs >= intervalDays * 24 * 60 * 60 * 1000;
        if (due) {
          getSavedBackupFolderHandle()
            .then(async (handle) => {
              if (!handle) return;
              const ok = await checkFolderPermission(handle, false);
              if (!ok) return;
              const snap = await apiFetch<Record<string, unknown>>('/api/backups/export-json');
              const stamp = new Date().toISOString().replace(/[:.]/g, '-');
              const res = await writeSnapshotToPcFolder(handle, `drmaysam_auto_${stamp}.json`, JSON.stringify(snap, null, 2), {
                keepCount,
                isAuto: true,
                requestPermission: false,
              });
              if (res.written) {
                localStorage.setItem('drmaysam_last_pc_auto_backup', new Date().toISOString());
              }
            })
            .catch(() => {
              // Silent background check never disrupts clinic workflow
            });
        }
      }

      const list: Array<{ title: string; meta: string; nav: NavModule }> = [];
      if (dash.kpis.waitingPatients > 0) {
        list.push({
          title: tr(lang, `${dash.kpis.waitingPatients} مرضى في الانتظار اليوم`, `${dash.kpis.waitingPatients} waiting patients today`),
          meta: tr(lang, 'المواعيد', 'Appointments'),
          nav: 'appointments',
        });
      }
      if ((dash.alerts.overdueLabCount || dash.kpis.overdueLabCount || 0) > 0) {
        const cnt = dash.alerts.overdueLabCount || dash.kpis.overdueLabCount || 0;
        list.push({
          title: tr(lang, `${cnt} طلبات مخبرية متأخرة عن موعد التسليم`, `${cnt} overdue dental lab orders`),
          meta: tr(lang, 'مختبر الأسنان', 'Lab Orders'),
          nav: 'lab_orders',
        });
      }
      if ((dash.alerts.readyLabCount || dash.kpis.readyLabCount || 0) > 0) {
        const cnt = dash.alerts.readyLabCount || dash.kpis.readyLabCount || 0;
        list.push({
          title: tr(lang, `${cnt} طلبات مخبرية مستلمة وجاهزة للتركيب`, `${cnt} lab orders received & ready for fitting`),
          meta: tr(lang, 'مختبر الأسنان', 'Lab Orders'),
          nav: 'lab_orders',
        });
      }
      if ((dash.kpis.overdueInvoicesCount || 0) > 0) {
        list.push({
          title: tr(lang, `${dash.kpis.overdueInvoicesCount} فواتير غير مدفوعة بالكامل`, `${dash.kpis.overdueInvoicesCount} unpaid/partial invoices`),
          meta: tr(lang, 'المالية', 'Finance'),
          nav: 'finance',
        });
      }
      for (const s of dash.alerts.lowStockItems) {
        list.push({
          title: tr(lang, `مخزون منخفض: ${s.name} (${s.quantity})`, `Low stock: ${s.name} (${s.quantity})`),
          meta: tr(lang, 'المخزون', 'Inventory'),
          nav: 'inventory',
        });
      }
      for (const ex of dash.alerts.expiringItems) {
        list.push({
          title: tr(lang, `قريب الانتهاء: ${ex.name}`, `Expiring soon: ${ex.name}`),
          meta: ex.expiry_date,
          nav: 'inventory',
        });
      }
      setAlerts(list);
    } catch {
      // handled by unauthorized handler
    }
  };

  useEffect(() => {
    if (stage === 'app' && user) {
      loadWorkspaceBootstrap();
    }
  }, [stage, user]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const t = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{
          patients: Array<{ id: string; patient_code: string; full_name: string; phone: string }>;
          invoices: Array<{ id: string; invoice_number: string; patient_name: string; total: number; currency: string }>;
        }>(`/api/search?q=${encodeURIComponent(searchQuery)}`);
        setSearchResults(res);
      } catch {
        // ignore transient errors
      }
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setSessionToken(null);
    setUser(null);
    setSelectedPatientId(null);
    setStage('login');
  };

  const openPatientDossier = (patientId: string) => {
    setSelectedPatientId(patientId);
    setActiveNav('patients');
    setSearchQuery('');
    setSearchResults(null);
  };

  if (stage === 'splash') {
    return (
      <SplashScreen
        lang={lang}
        version={clinicSettings.version || '1.3.0'}
        onReady={(defaultLang) => {
          setLang(defaultLang);
          setStage('login');
        }}
      />
    );
  }

  if (stage === 'login' || !user) {
    return (
      <LoginScreen
        lang={lang}
        version={clinicSettings.version || '1.3.0'}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onLogin={(u) => {
          setUser(u);
          setActiveNav('dashboard');
          setStage('app');
        }}
      />
    );
  }

  const todayFormatted = new Date().toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen flex bg-[#F3F5F7] text-[#29323D]">
      {/* Sidebar Desktop + Mobile Drawer */}
      <aside
        className={`no-print fixed inset-y-0 z-40 w-[248px] bg-[#0F2A5C] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          lang === 'ar' ? 'right-0' : 'left-0'
        } ${
          mobileMenu
            ? 'translate-x-0'
            : lang === 'ar'
            ? 'translate-x-full'
            : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <ToothMark size={36} variant="gold" />
            <div className="min-w-0" dir="ltr">
              <div
                className="text-lg font-bold tracking-wide text-white leading-none"
                style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
              >
                DR MAYSAM
              </div>
              <div className="text-[10px] text-[#F1D891] mt-1 tracking-wide truncate">
                Dental Clinic ERP
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenu(false)}
            className="lg:hidden text-white/70 hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map(({ key, icon: Icon }) => {
            const active = activeNav === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveNav(key);
                  if (key !== 'patients') setSelectedPatientId(null);
                  setMobileMenu(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#174A78] text-white border border-[#C7A76C]/35'
                    : 'text-white/75 hover:bg-white/8 hover:text-white border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F1D891]' : 'text-white/65'}`} />
                <span className="truncate">{NAV_LABELS[key][lang]}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="flex items-center gap-2.5">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={lang === 'ar' ? user.fullNameAr : user.fullNameEn}
                className="w-9 h-9 rounded-md object-cover border border-[#C7A76C]/40 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-md bg-[#174A78] text-[#F1D891] flex items-center justify-center font-bold text-sm shrink-0">
                {(lang === 'ar' ? user.fullNameAr : user.fullNameEn).charAt(0)}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {lang === 'ar' ? user.fullNameAr : user.fullNameEn}
              </div>
              <div className="text-[11px] text-white/60 truncate">
                {lang === 'ar' ? user.roleLabelAr : user.roleLabelEn}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-2 text-xs text-white/80 hover:text-white bg-white/8 hover:bg-white/15 rounded-md cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{tr(lang, 'تسجيل الخروج', 'Sign Out')}</span>
          </button>
        </div>
      </aside>

      {mobileMenu && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileMenu(false)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 h-16 bg-white border-b border-[#E1E6EC] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              className="lg:hidden p-2 rounded-md border border-[#E1E6EC] text-[#174A78]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-[#0F2A5C] truncate whitespace-nowrap">
                {NAV_LABELS[activeNav][lang]}
              </h1>
              <div className="text-[11px] text-[#8A97A8] hidden sm:block truncate">{todayFormatted}</div>
            </div>
          </div>

          {/* Global Search */}
          <div className="relative flex-1 max-w-sm hidden md:block">
            <Search
              className={`w-4 h-4 text-[#8CA0B5] absolute top-1/2 -translate-y-1/2 ${
                lang === 'ar' ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(lang, 'بحث عام (مرضى، فواتير، مواعيد)...', 'Global search (patients, invoices)...')}
              className={`w-full h-9 rounded-md border border-[#E1E6EC] bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#174A78] focus:bg-white ${
                lang === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
            {searchResults && (
              <div className="absolute top-11 inset-x-0 bg-white border border-[#E1E6EC] rounded-lg shadow-lg p-2 space-y-1 z-40">
                {searchResults.patients.length === 0 && searchResults.invoices.length === 0 ? (
                  <div className="p-3 text-center text-xs text-[#5B6877]">
                    {tr(lang, 'لا توجد نتائج مطابقة.', 'No matching results.')}
                  </div>
                ) : (
                  <>
                    {searchResults.patients.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => openPatientDossier(p.id)}
                        className="w-full text-start px-3 py-2 rounded hover:bg-[#F3F5F7] text-xs flex justify-between cursor-pointer"
                      >
                        <span className="font-medium text-[#174A78]">{p.full_name}</span>
                        <span className="font-mono text-[#8A97A8]">{p.patient_code}</span>
                      </button>
                    ))}
                    {searchResults.invoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => {
                          setActiveNav('finance');
                          setSearchQuery('');
                          setSearchResults(null);
                        }}
                        className="w-full text-start px-3 py-2 rounded hover:bg-[#F3F5F7] text-xs flex justify-between cursor-pointer"
                      >
                        <span>{inv.invoice_number} · {inv.patient_name}</span>
                        <span className="font-mono text-[#2E9D72]">{inv.total} {inv.currency}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#174A78] bg-[#EAF1F8] hover:bg-[#DCE8F4] rounded-md cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-md border border-[#E1E6EC] hover:bg-[#F3F5F7] text-[#5B6877] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#D9534F] text-white text-[10px] font-bold flex items-center justify-center">
                    {alerts.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div
                  className={`absolute top-11 w-72 bg-white border border-[#E1E6EC] rounded-lg shadow-lg p-3 z-40 space-y-2 ${
                    lang === 'ar' ? 'left-0' : 'right-0'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#0F2A5C] pb-1.5 border-b border-[#F0F2F5]">
                    {tr(lang, 'التنبيهات السريرية والمخزنية', 'Clinic Alerts')}
                  </div>
                  {alerts.length === 0 ? (
                    <div className="text-xs text-[#5B6877] py-2">{tr(lang, 'لا توجد تنبيهات حالية.', 'All clear.')}</div>
                  ) : (
                    alerts.map((al, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setActiveNav(al.nav);
                          setNotifOpen(false);
                        }}
                        className="w-full text-start p-2 rounded hover:bg-[#F3F5F7] cursor-pointer"
                      >
                        <div className="text-xs text-[#29323D] font-medium">{al.title}</div>
                        <div className="text-[10px] text-[#8A97A8]">{al.meta}</div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView lang={lang} onNavigate={setActiveNav} onOpenPatient={openPatientDossier} />
          )}
          {activeNav === 'patients' && (
            <PatientsView
              lang={lang}
              selectedPatientId={selectedPatientId}
              clinicSettings={clinicSettings}
              presets={presets}
              onSelectPatient={setSelectedPatientId}
              onPatientsChanged={loadWorkspaceBootstrap}
              onPrint={setPrintDoc}
              onNotify={notify}
            />
          )}
          {activeNav === 'appointments' && (
            <AppointmentsView
              lang={lang}
              patients={patients}
              presets={presets}
              onOpenPatient={openPatientDossier}
              onNotify={notify}
            />
          )}
          {activeNav === 'odontogram' && (
            <OdontogramView
              lang={lang}
              patients={patients}
              clinicSettings={clinicSettings}
              presets={presets}
              onPrintDoc={setPrintDoc}
              onNavigate={setActiveNav}
              onNotify={notify}
            />
          )}
          {activeNav === 'treatments' && (
            <TreatmentsView lang={lang} patients={patients} onNotify={notify} />
          )}
          {activeNav === 'plans' && (
            <TreatmentPlansView lang={lang} patients={patients} onNotify={notify} />
          )}
          {activeNav === 'lab_orders' && (
            <LabOrdersView lang={lang} patients={patients} onOpenPatient={openPatientDossier} onNotify={notify} />
          )}
          {activeNav === 'prescriptions' && (
            <PrescriptionsView
              lang={lang}
              patients={patients}
              clinicSettings={clinicSettings}
              onPrint={setPrintDoc}
              onNotify={notify}
            />
          )}
          {activeNav === 'finance' && (
            <FinanceView lang={lang} patients={patients} presets={presets} onPrint={setPrintDoc} onNotify={notify} />
          )}
          {activeNav === 'inventory' && <InventoryView lang={lang} presets={presets} onNotify={notify} />}
          {activeNav === 'reports' && <ReportsView lang={lang} onNotify={notify} />}
          {activeNav === 'settings' && (
            <SettingsView
              lang={lang}
              user={user}
              clinicSettings={clinicSettings}
              presets={presets}
              onSettingsUpdated={setClinicSettings}
              onPresetsUpdated={setPresets}
              onUserUpdated={setUser}
              onDatabaseWiped={() => {
                setSessionToken(null);
                setUser(null);
                setPatients([]);
                setAlerts([]);
                setSelectedPatientId(null);
                setStage('login');
                notify(tr(lang, 'تم حذف قاعدة البيانات بالكامل. أنشئ حساب المالك الجديد للبدء.', 'Database wiped. Create a new owner account to start fresh.'));
              }}
              onChangeLang={setLang}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Print Studio Modal */}
      <PrintStudioModal
        lang={lang}
        doc={printDoc}
        clinicSettings={clinicSettings}
        onClose={() => setPrintDoc(null)}
      />

      {/* Toast Notifications */}
      {toast && (
        <div
          className={`no-print fixed bottom-5 z-50 px-4 py-3 rounded-lg shadow-lg text-sm font-medium border transition-all ${
            lang === 'ar' ? 'left-5' : 'right-5'
          } ${
            toast.type === 'error'
              ? 'bg-[#FCECEB] text-[#B63E3A] border-[#F5C5C3]'
              : 'bg-[#0F2A5C] text-white border-[#C7A76C]/40'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
