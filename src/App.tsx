import { useEffect, useRef, useState } from 'react';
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
  PanelLeftClose,
  PanelLeftOpen,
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

const NAV_GROUPS: Array<{
  id: string;
  ar: string;
  en: string;
  items: Array<{ key: NavModule; icon: typeof LayoutDashboard }>;
}> = [
  {
    id: 'front',
    ar: 'الاستقبال والملفات',
    en: 'Reception',
    items: [
      { key: 'dashboard', icon: LayoutDashboard },
      { key: 'patients', icon: Users },
      { key: 'appointments', icon: Calendar },
    ],
  },
  {
    id: 'clinical',
    ar: 'العيادة والمختبر',
    en: 'Clinical & Lab',
    items: [
      { key: 'odontogram', icon: Activity },
      { key: 'treatments', icon: Stethoscope },
      { key: 'plans', icon: ClipboardList },
      { key: 'lab_orders', icon: FlaskConical },
      { key: 'prescriptions', icon: FileSignature },
    ],
  },
  {
    id: 'finance',
    ar: 'المالية والمخزون',
    en: 'Finance & Stock',
    items: [
      { key: 'finance', icon: Wallet },
      { key: 'inventory', icon: Package },
      { key: 'reports', icon: BarChart3 },
    ],
  },
  {
    id: 'system',
    ar: 'الإدارة',
    en: 'System',
    items: [{ key: 'settings', icon: Settings }],
  },
];

export default function App() {
  const [stage, setStage] = useState<'splash' | 'login' | 'app'>('splash');
  const [lang, setLang] = useState<Lang>('ar');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeNav, setActiveNav] = useState<NavModule>('dashboard');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('drmaysam_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const [clinicSettings, setClinicSettings] = useState<Record<string, string>>({ version: '1.3.0' });
  const [presets, setPresets] = useState<FieldPresetsMap>(DEFAULT_FIELD_PRESETS);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocPayload | null>(null);

  // Global search
  const searchInputRef = useRef<HTMLInputElement>(null);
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

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('drmaysam_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  useEffect(() => {
    if (stage !== 'app') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape') {
        setSearchResults(null);
        setNotifOpen(false);
        setMobileMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage]);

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

  const activeGroup = NAV_GROUPS.find((g) => g.items.some((i) => i.key === activeNav));

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen flex bg-[#EEF2F6] text-[#1F2933]">
      {/* Sidebar Desktop (Collapsible Rail) + Mobile Drawer */}
      <aside
        className={`no-print fixed inset-y-0 z-40 bg-[#0F2A5C] text-white flex flex-col transition-all duration-150 lg:static lg:translate-x-0 shrink-0 ${
          sidebarCollapsed ? 'lg:w-[60px] w-[224px]' : 'w-[224px]'
        } ${lang === 'ar' ? 'right-0 border-l border-[#091D42]' : 'left-0 border-r border-[#091D42]'} ${
          mobileMenu
            ? 'translate-x-0'
            : lang === 'ar'
            ? 'translate-x-full'
            : '-translate-x-full'
        }`}
      >
        <div
          className={`h-12 px-3 border-b border-white/10 flex items-center gap-2 shrink-0 ${
            sidebarCollapsed ? 'lg:justify-center justify-between' : 'justify-between'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ToothMark size={28} variant="gold" />
            <div className={`min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`} dir="ltr">
              <div
                className="text-[15px] font-bold tracking-wide text-white leading-none whitespace-nowrap"
                style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
              >
                DR MAYSAM
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenu(false)}
            className="lg:hidden text-white/70 hover:text-white p-1"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="space-y-0.5">
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1 text-[10px] font-medium text-white/45 tracking-wide truncate">
                  {group[lang]}
                </div>
              )}
              {group.items.map(({ key, icon: Icon }) => {
                const active = activeNav === key;
                return (
                  <button
                    key={key}
                    type="button"
                    title={sidebarCollapsed ? NAV_LABELS[key][lang] : undefined}
                    onClick={() => {
                      setActiveNav(key);
                      if (key !== 'patients') setSelectedPatientId(null);
                      setMobileMenu(false);
                    }}
                    className={`w-full flex items-center gap-2.5 h-8 rounded text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      sidebarCollapsed ? 'lg:justify-center lg:px-0 px-2.5' : 'px-2.5'
                    } ${
                      active
                        ? 'bg-[#174A78] text-white'
                        : 'text-white/75 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E9CF8E]' : 'text-white/60'}`} />
                    <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                      {NAV_LABELS[key][lang]}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-2 border-t border-white/10 space-y-2 shrink-0">
          <div className={`flex items-center gap-2 px-1 ${sidebarCollapsed ? 'lg:justify-center' : ''}`}>
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={lang === 'ar' ? user.fullNameAr : user.fullNameEn}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded object-cover border border-white/20 shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded bg-[#174A78] text-[#E9CF8E] flex items-center justify-center font-bold text-xs shrink-0">
                {(lang === 'ar' ? user.fullNameAr : user.fullNameEn).charAt(0)}
              </div>
            )}
            <div className={`min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
              <div className="text-[11.5px] font-semibold text-white truncate leading-tight">
                {lang === 'ar' ? user.fullNameAr : user.fullNameEn}
              </div>
              <div className="text-[10px] text-white/55 truncate leading-tight">
                {lang === 'ar' ? user.roleLabelAr : user.roleLabelEn}
              </div>
            </div>
          </div>

          <div className={`flex items-center gap-1.5 ${sidebarCollapsed ? 'lg:flex-col' : ''}`}>
            <button
              type="button"
              onClick={handleLogout}
              title={tr(lang, 'تسجيل الخروج', 'Sign Out')}
              className="flex-1 w-full flex items-center justify-center gap-1.5 h-7 text-[11px] text-white/75 hover:text-white bg-white/6 hover:bg-white/12 rounded cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:hidden' : ''}>
                {tr(lang, 'خروج', 'Sign Out')}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={
                sidebarCollapsed
                  ? tr(lang, 'توسيع القائمة الجانبية', 'Expand sidebar')
                  : tr(lang, 'طي القائمة الجانبية', 'Collapse sidebar')
              }
              className="hidden lg:flex items-center justify-center w-7 h-7 text-white/65 hover:text-white hover:bg-white/10 rounded cursor-pointer shrink-0 transition-colors"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
            </button>
          </div>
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
        {/* Slim Desktop Command Bar */}
        <header className="no-print sticky top-0 z-20 h-12 bg-white border-b border-[#D8E0E8] px-3.5 lg:px-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              className="lg:hidden p-1.5 rounded border border-[#D8E0E8] text-[#174A78]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              {activeGroup && (
                <span className="text-xs text-[#6B7A8C] hidden sm:inline whitespace-nowrap">
                  {activeGroup[lang]}
                </span>
              )}
              {activeGroup && <span className="text-[#C3CDD8] hidden sm:inline">/</span>}
              <h1 className="text-sm font-bold text-[#0F2A5C] truncate whitespace-nowrap">
                {NAV_LABELS[activeNav][lang]}
              </h1>
              <span className="text-[#D8E0E8] hidden xl:inline">·</span>
              <span className="text-[11px] text-[#6B7A8C] hidden xl:inline whitespace-nowrap tabular-nums">
                {todayFormatted}
              </span>
            </div>
          </div>

          {/* Global Search (Ctrl+K) */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <Search
              className={`w-3.5 h-3.5 text-[#7B8A9A] absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                lang === 'ar' ? 'right-2.5' : 'left-2.5'
              }`}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(lang, 'بحث سريع عن مريض أو فاتورة...', 'Quick search patient or invoice...')}
              className={`w-full h-8 rounded border border-[#D8E0E8] bg-[#F5F7FA] text-xs focus:outline-none focus:border-[#174A78] focus:bg-white ${
                lang === 'ar' ? 'pr-8 pl-14' : 'pl-8 pr-14'
              }`}
            />
            <kbd
              dir="ltr"
              className={`absolute top-1/2 -translate-y-1/2 text-[10px] font-mono text-[#7B8A9A] pointer-events-none ${
                lang === 'ar' ? 'left-2.5' : 'right-2.5'
              }`}
            >
              Ctrl+K
            </kbd>
            {searchResults && (
              <div className="absolute top-10 inset-x-0 bg-white border border-[#D8E0E8] rounded-md shadow-lg p-1.5 space-y-0.5 z-40 max-h-80 overflow-y-auto">
                {searchResults.patients.length === 0 && searchResults.invoices.length === 0 ? (
                  <div className="p-3 text-center text-xs text-[#52606D]">
                    {tr(lang, 'لا توجد نتائج مطابقة.', 'No matching results.')}
                  </div>
                ) : (
                  <>
                    {searchResults.patients.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => openPatientDossier(p.id)}
                        className="w-full text-start px-2.5 py-1.5 rounded hover:bg-[#EEF2F6] text-xs flex justify-between cursor-pointer"
                      >
                        <span className="font-medium text-[#174A78] truncate">{p.full_name}</span>
                        <span className="font-mono text-[#6B7A8C] tabular-nums shrink-0">{p.patient_code}</span>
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
                        className="w-full text-start px-2.5 py-1.5 rounded hover:bg-[#EEF2F6] text-xs flex justify-between cursor-pointer"
                      >
                        <span className="truncate">{inv.invoice_number} · {inv.patient_name}</span>
                        <span className="font-mono text-[#1E7F5B] tabular-nums shrink-0">{inv.total} {inv.currency}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[#174A78] border border-[#D8E0E8] hover:bg-[#EEF2F6] rounded cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative h-8 w-8 flex items-center justify-center rounded border border-[#D8E0E8] hover:bg-[#EEF2F6] text-[#52606D] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B63E3A] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {alerts.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div
                  className={`absolute top-10 w-80 bg-white border border-[#D8E0E8] rounded-md shadow-lg p-2.5 z-40 space-y-1.5 ${
                    lang === 'ar' ? 'left-0' : 'right-0'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#0F2A5C] pb-1.5 border-b border-[#E5EBF0] flex items-center justify-between">
                    <span>{tr(lang, 'تنبيهات العيادة', 'Clinic Alerts')}</span>
                    <span className="font-mono text-[11px] text-[#6B7A8C] tabular-nums">{alerts.length}</span>
                  </div>
                  {alerts.length === 0 ? (
                    <div className="text-xs text-[#52606D] py-2">{tr(lang, 'لا توجد تنبيهات حالية.', 'All clear.')}</div>
                  ) : (
                    alerts.map((al, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setActiveNav(al.nav);
                          setNotifOpen(false);
                        }}
                        className="w-full text-start px-2 py-1.5 rounded hover:bg-[#EEF2F6] cursor-pointer"
                      >
                        <div className="text-xs text-[#1F2933] font-medium">{al.title}</div>
                        <div className="text-[10.5px] text-[#6B7A8C]">{al.meta}</div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Full-Width Desktop Module Viewport */}
        <main className="flex-1 p-3.5 lg:p-4 w-full min-w-0">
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
