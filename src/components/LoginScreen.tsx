import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Eye, EyeOff, Globe, Lock, ShieldCheck, Trash2, User as UserIcon } from 'lucide-react';
import { apiFetch, setSessionToken } from '../lib/api';
import { tr } from '../lib/i18n';
import type { AuthUser, Lang } from '../types';
import { ToothMark } from './ToothLogo';

interface LoginScreenProps {
  lang: Lang;
  version: string;
  onToggleLang: () => void;
  onLogin: (user: AuthUser) => void;
}

interface AccountHint {
  username: string;
  full_name_ar: string;
  full_name_en: string;
  role_name: string;
  label_ar: string;
  label_en: string;
}

interface HintsResponse {
  version: string;
  setupRequired: boolean;
  clinicNameAr: string;
  clinicNameEn: string;
  accounts: AccountHint[];
}

export function LoginScreen({ lang, version, onToggleLang, onLogin }: LoginScreenProps) {
  const [mode, setMode] = useState<'loading' | 'setup' | 'login' | 'delete_account'>('loading');
  const [hints, setHints] = useState<HintsResponse | null>(null);

  // Login state
  const [username, setUsername] = useState(() => localStorage.getItem('drmaysam_remember_user') || '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem('drmaysam_remember_user')));
  const [showPass, setShowPass] = useState(false);

  // First-run owner setup state
  const [setupForm, setSetupForm] = useState({
    clinicNameAr: 'عيادة د. ميسم لطب وتجميل الأسنان',
    clinicNameEn: 'DR MAYSAM Dental Clinic',
    phone: '',
    fullNameAr: '',
    username: '',
    password: '',
    confirmPassword: '',
  });

  // Forgot password -> delete account state
  const [delUsername, setDelUsername] = useState('');
  const [delConfirm, setDelConfirm] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadHints = async () => {
    try {
      const res = await fetch('/api/auth/hints');
      const data = (await res.json()) as HintsResponse;
      setHints(data);
      setSetupForm((cur) => ({
        ...cur,
        clinicNameAr: data.clinicNameAr || cur.clinicNameAr,
        clinicNameEn: data.clinicNameEn || cur.clinicNameEn,
      }));
      if (data.setupRequired || !data.accounts || data.accounts.length === 0) {
        setMode('setup');
      } else {
        setMode('login');
      }
    } catch {
      setMode('login');
    }
  };

  useEffect(() => {
    loadHints();
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!username.trim() || !password) {
      setError(tr(lang, 'يرجى إدخال اسم المستخدم وكلمة المرور.', 'Please enter username and password.'));
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (remember) {
        localStorage.setItem('drmaysam_remember_user', username.trim());
      } else {
        localStorage.removeItem('drmaysam_remember_user');
      }
      setSessionToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError(
        (err as Error).message === 'Invalid username or password'
          ? tr(lang, 'اسم المستخدم أو كلمة المرور غير صحيحة.', 'Invalid username or password.')
          : (err as Error).message,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSetupOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!setupForm.fullNameAr.trim() || !setupForm.username.trim()) {
      setError(tr(lang, 'يرجى إدخال الاسم الكامل واسم المستخدم.', 'Please enter full name and username.'));
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(setupForm.username.trim())) {
      setError(
        tr(
          lang,
          'اسم المستخدم يجب أن يكون 3 أحرف على الأقل (أحرف إنجليزية أو أرقام أو . _ - فقط).',
          'Username must be 3-40 chars using English letters, numbers, dot, underscore, or dash.',
        ),
      );
      return;
    }
    if (setupForm.password.length < 6) {
      setError(tr(lang, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.', 'Password must be at least 6 characters.'));
      return;
    }
    if (setupForm.password !== setupForm.confirmPassword) {
      setError(tr(lang, 'تأكيد كلمة المرور غير مطابق.', 'Passwords do not match.'));
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup-owner', {
        method: 'POST',
        body: JSON.stringify({
          clinicNameAr: setupForm.clinicNameAr.trim(),
          clinicNameEn: setupForm.clinicNameEn.trim(),
          phone: setupForm.phone.trim(),
          fullNameAr: setupForm.fullNameAr.trim(),
          fullNameEn: setupForm.fullNameAr.trim(),
          username: setupForm.username.trim(),
          password: setupForm.password,
        }),
      });
      localStorage.setItem('drmaysam_remember_user', setupForm.username.trim());
      setSessionToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedUser = delUsername.trim();
    const trimmedConfirm = delConfirm.trim();
    if (!trimmedUser || !trimmedConfirm) {
      setError(
        tr(
          lang,
          'يرجى كتابة اسم المستخدم وعبارة التأكيد.',
          'Please enter the exact username and confirmation phrase.',
        ),
      );
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; deletedUsername: string; setupRequired: boolean }>(
        '/api/auth/forgot-delete-account',
        {
          method: 'POST',
          body: JSON.stringify({
            username: trimmedUser,
            confirmText: trimmedConfirm,
          }),
        },
      );
      if (localStorage.getItem('drmaysam_remember_user') === res.deletedUsername) {
        localStorage.removeItem('drmaysam_remember_user');
      }
      setUsername('');
      setPassword('');
      setDelUsername('');
      setDelConfirm('');
      await loadHints();
      if (res.setupRequired) {
        setNotice(
          tr(
            lang,
            `تم حذف الحساب "${res.deletedUsername}". يمكنك الآن إنشاء حساب المالك الجديد مباشرة.`,
            `Account "${res.deletedUsername}" deleted. You can now create a new owner account.`,
          ),
        );
      } else {
        setNotice(
          tr(
            lang,
            `تم حذف الحساب "${res.deletedUsername}" وإلغاء جلساته مع بقاء جميع سجلات المرضى محفوظة.`,
            `Account "${res.deletedUsername}" deleted and sessions revoked. Patient records remain intact.`,
          ),
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;
  const expectedPhrase = tr(lang, 'حذف الحساب', 'DELETE ACCOUNT');

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="min-h-screen w-full bg-[#F3F5F7] flex items-center justify-center p-4 lg:p-8"
    >
      <div className="w-full max-w-[1060px] bg-white rounded-xl border border-[#E1E6EC] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-[0_12px_40px_rgba(15,42,92,0.08)]">
        {/* Visual Side Panel */}
        <div className="relative lg:col-span-5 min-h-[240px] lg:min-h-[620px] bg-[#0F2A5C] overflow-hidden flex flex-col justify-between">
          <img
            src="/src/assets/images/clinic_login_interior_1797628272859.jpg"
            alt={tr(lang, 'غرفة عيادة د. ميسم لطب الأسنان', 'DR MAYSAM Dental Clinic interior')}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F2A5C]/92 via-[#0F2A5C]/50 to-[#0F2A5C]/30" />
          <div className="relative z-10 p-6 flex items-center justify-between gap-2">
            <div className="text-white/90 text-xs font-medium tracking-wide">
              {tr(lang, 'نظام إدارة عيادات الأسنان', 'Dental Clinic Management System')}
            </div>
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-white/15 hover:bg-white/25 rounded-md border border-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>
          </div>
          <div className="relative z-10 p-8 text-white">
            <div
              className="text-4xl font-bold tracking-wide text-white"
              style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
              dir="ltr"
            >
              DR MAYSAM
            </div>
            <div
              className="mt-1 text-3xl text-[#F1D891]"
              style={{ fontFamily: '"Pinyon Script", cursive' }}
              dir="ltr"
            >
              Where Beauty Meets Dentistry
            </div>
            <p className="mt-4 text-sm text-white/85 leading-relaxed">
              {tr(
                lang,
                'نظام عيادة حقيقي خالٍ من البيانات الوهمية بقاعدة بيانات محلية آمنة، ومخطط سني تشريحي واقعي مرتبط بالعلاجات والفواتير.',
                'Real clinic ERP with zero dummy data, secure local SQLite storage, and a realistic anatomical odontogram linked to treatments and billing.',
              )}
            </p>
          </div>
        </div>

        {/* Form Side Panel */}
        <div className="lg:col-span-7 p-7 lg:p-11 flex flex-col justify-between bg-white">
          <div>
            <div className="flex flex-col items-center text-center mb-6">
              <ToothMark size={48} variant="gold" />
              <h1
                className="mt-2.5 text-3xl font-bold text-[#0F2A5C] tracking-wide"
                style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
                dir="ltr"
              >
                DR MAYSAM
              </h1>
              <p className="text-xs text-[#5B6877] mt-0.5">
                {mode === 'setup'
                  ? tr(lang, 'إعداد حساب المالك الأول — عيادة جديدة نظيفة', 'First-Run Owner Setup — Clean Clinic Start')
                  : mode === 'delete_account'
                  ? tr(lang, 'استعادة الوصول — حذف حساب مسجّل', 'Account Recovery — Delete Account')
                  : tr(lang, 'تسجيل الدخول إلى نظام العيادة', 'Sign in to Clinic ERP')}
              </p>
            </div>

            {notice && (
              <div className="mb-4 p-3 rounded-md bg-[#EBF7F2] border border-[#BEE3D4] text-xs text-[#1D6E4F]">
                {notice}
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 rounded-md bg-[#FCECEB] border border-[#F5C5C3] text-xs text-[#B63E3A]">
                {error}
              </div>
            )}

            {mode === 'loading' && (
              <div className="py-12 text-center text-sm text-[#5B6877]">
                {tr(lang, 'جاري فحص حالة قاعدة البيانات...', 'Checking database status...')}
              </div>
            )}

            {/* 1. First-Run Owner Setup */}
            {mode === 'setup' && (
              <form onSubmit={handleSetupOwner} className="space-y-3.5">
                <div className="p-3 rounded-md bg-[#F8FAFC] border border-[#E1E6EC] flex items-start gap-2.5 text-xs text-[#29323D]">
                  <ShieldCheck className="w-4 h-4 text-[#174A78] shrink-0 mt-0.5" />
                  <span>
                    {tr(
                      lang,
                      'قاعدة البيانات نظيفة ولا تحتوي على أي حسابات أو مرضى وهميين. أنشئ حساب الطبيبة/المدير الرئيسي للبدء.',
                      'The database is clean with zero dummy accounts or patients. Create the primary owner/admin account to begin.',
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#29323D] mb-1">
                      {tr(lang, 'اسم الطبيبة / المالك الكامل *', 'Owner / Dentist Full Name *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={setupForm.fullNameAr}
                      onChange={(e) => setSetupForm({ ...setupForm, fullNameAr: e.target.value })}
                      placeholder={tr(lang, 'د. ميسم الأحمد', 'Dr. Maysam Al-Ahmad')}
                      className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm focus:outline-none focus:border-[#174A78] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29323D] mb-1">
                      {tr(lang, 'اسم المستخدم (إنجليزي) *', 'Username (Latin) *')}
                    </label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={setupForm.username}
                      onChange={(e) => setSetupForm({ ...setupForm, username: e.target.value })}
                      placeholder="drmaysam"
                      className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm font-mono focus:outline-none focus:border-[#174A78] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29323D] mb-1">
                      {tr(lang, 'اسم العيادة (عربي)', 'Clinic Name (Arabic)')}
                    </label>
                    <input
                      type="text"
                      value={setupForm.clinicNameAr}
                      onChange={(e) => setSetupForm({ ...setupForm, clinicNameAr: e.target.value })}
                      className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm focus:outline-none focus:border-[#174A78] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29323D] mb-1">
                      {tr(lang, 'هاتف العيادة (اختياري)', 'Clinic Phone (Optional)')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={setupForm.phone}
                      onChange={(e) => setSetupForm({ ...setupForm, phone: e.target.value })}
                      placeholder="+963 ..."
                      className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm font-mono focus:outline-none focus:border-[#174A78] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29323D] mb-1">
                      {tr(lang, 'كلمة المرور (6 أحرف على الأقل) *', 'Password (min 6 chars) *')}
                    </label>
                    <input
                      type="password"
                      required
                      dir="ltr"
                      value={setupForm.password}
                      onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })}
                      className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm focus:outline-none focus:border-[#174A78] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29323D] mb-1">
                      {tr(lang, 'تأكيد كلمة المرور *', 'Confirm Password *')}
                    </label>
                    <input
                      type="password"
                      required
                      dir="ltr"
                      value={setupForm.confirmPassword}
                      onChange={(e) => setSetupForm({ ...setupForm, confirmPassword: e.target.value })}
                      className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm focus:outline-none focus:border-[#174A78] focus:bg-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 mt-1 rounded-md bg-[#174A78] hover:bg-[#123A5E] text-white font-medium text-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {loading
                    ? tr(lang, 'جاري إنشاء الحساب...', 'Creating account...')
                    : tr(lang, 'إنشاء حساب المالك والدخول', 'Create Owner Account & Enter')}
                </button>
              </form>
            )}

            {/* 2. Standard Sign In */}
            {mode === 'login' && (
              <>
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-[#29323D] mb-1.5">
                      {tr(lang, 'اسم المستخدم', 'Username')}
                    </label>
                    <div className="relative">
                      <UserIcon
                        className={`w-4 h-4 text-[#8CA0B5] absolute top-1/2 -translate-y-1/2 ${
                          lang === 'ar' ? 'right-3.5' : 'left-3.5'
                        }`}
                      />
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        autoComplete="username"
                        dir="ltr"
                        placeholder={tr(lang, 'أدخل اسم المستخدم', 'Enter username')}
                        className={`w-full h-11 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm text-[#29323D] focus:outline-none focus:border-[#174A78] focus:bg-white transition-colors ${
                          lang === 'ar' ? 'pr-10 pl-3 text-right' : 'pl-10 pr-3 text-left'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#29323D] mb-1.5">
                      {tr(lang, 'كلمة المرور', 'Password')}
                    </label>
                    <div className="relative">
                      <Lock
                        className={`w-4 h-4 text-[#8CA0B5] absolute top-1/2 -translate-y-1/2 ${
                          lang === 'ar' ? 'right-3.5' : 'left-3.5'
                        }`}
                      />
                      <input
                        type={showPass ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                        dir="ltr"
                        placeholder="••••••••"
                        className={`w-full h-11 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm text-[#29323D] focus:outline-none focus:border-[#174A78] focus:bg-white transition-colors ${
                          lang === 'ar' ? 'pr-10 pl-10 text-right' : 'pl-10 pr-10 text-left'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label={showPass ? 'Hide password' : 'Show password'}
                        className={`absolute top-1/2 -translate-y-1/2 text-[#6B7888] hover:text-[#174A78] cursor-pointer ${
                          lang === 'ar' ? 'left-3' : 'right-3'
                        }`}
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-[#5B6877] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="rounded border-[#C8D1DC] text-[#174A78] focus:ring-[#174A78]"
                      />
                      <span>{tr(lang, 'تذكر اسم المستخدم', 'Remember username')}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setDelUsername(username.trim());
                        setDelConfirm('');
                        setMode('delete_account');
                      }}
                      className="text-xs font-medium text-[#B63E3A] hover:text-[#8E2D2A] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {tr(lang, 'نسيت كلمة المرور؟ حذف الحساب', 'Forgot password? Delete account')}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 rounded-md bg-[#174A78] hover:bg-[#123A5E] text-white font-medium text-sm transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {loading
                      ? tr(lang, 'جاري التحقق...', 'Signing in...')
                      : tr(lang, 'دخول إلى النظام', 'Sign In')}
                  </button>
                </form>

                {hints && hints.accounts.length > 0 && (
                  <div className="mt-5 pt-4 border-t border-[#E1E6EC]">
                    <div className="text-xs text-[#5B6877] mb-2">
                      {tr(lang, 'الحسابات المسجلة:', 'Registered accounts:')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {hints.accounts.map((acc) => (
                        <button
                          key={acc.username}
                          type="button"
                          onClick={() => setUsername(acc.username)}
                          className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                            username === acc.username
                              ? 'bg-[#EAF1F8] border-[#174A78]/30 text-[#174A78] font-medium'
                              : 'bg-[#F3F5F7] border-[#E1E6EC] text-[#5B6877] hover:text-[#29323D]'
                          }`}
                        >
                          <span dir="ltr" className="font-mono">{acc.username}</span>
                          <span className="mx-1.5 text-[#A0ACB9]">·</span>
                          <span>{lang === 'ar' ? acc.label_ar : acc.label_en}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* 3. Forgot Password -> Delete Account from Outside */}
            {mode === 'delete_account' && (
              <form onSubmit={handleDeleteAccount} className="space-y-4">
                <div className="p-3.5 rounded-md bg-[#FCECEB] border border-[#F5C5C3] flex items-start gap-2.5 text-xs text-[#8E2D2A] leading-relaxed">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D9534F]" />
                  <div>
                    <div className="font-semibold mb-0.5">
                      {tr(lang, 'حذف بيانات دخول الحساب فقط', 'Deletes account login credentials only')}
                    </div>
                    <div>
                      {tr(
                        lang,
                        'سيؤدي هذا إلى حذف الحساب وإلغاء جميع جلساته دون مسح ملفات المرضى أو الفواتير. إذا كان هو الحساب الأخير في النظام ستتمكن من إنشاء حساب مالك جديد فوراً.',
                        'This deletes the account and revokes its sessions without erasing patient records or invoices. If it is the last account, you can immediately create a new owner account.',
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#29323D] mb-1.5">
                    {tr(lang, 'اسم المستخدم المطابق تماماً *', 'Exact Username *')}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={delUsername}
                    onChange={(e) => setDelUsername(e.target.value)}
                    placeholder="drmaysam"
                    className="w-full h-11 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm font-mono focus:outline-none focus:border-[#D9534F] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#29323D] mb-1.5">
                    {tr(
                      lang,
                      `اكتب عبارة التأكيد: ${expectedPhrase}`,
                      `Type confirmation phrase: ${expectedPhrase}`,
                    )}
                  </label>
                  <input
                    type="text"
                    required
                    value={delConfirm}
                    onChange={(e) => setDelConfirm(e.target.value)}
                    placeholder={expectedPhrase}
                    className="w-full h-11 px-3 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-sm focus:outline-none focus:border-[#D9534F] focus:bg-white"
                  />
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('login');
                    }}
                    className="h-11 px-4 rounded-md border border-[#E1E6EC] bg-white hover:bg-[#F3F5F7] text-[#29323D] text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <BackIcon className="w-4 h-4" />
                    <span>{tr(lang, 'رجوع', 'Back')}</span>
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 h-11 rounded-md bg-[#D9534F] hover:bg-[#B63E3A] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>
                      {loading
                        ? tr(lang, 'جاري حذف الحساب...', 'Deleting account...')
                        : tr(lang, 'تأكيد حذف الحساب', 'Confirm Delete Account')}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-[#F0F2F5] flex items-center justify-between text-xs text-[#8A97A8]">
            <span>© 2026 DR MAYSAM</span>
            <span dir="ltr" className="font-mono tabular-nums">Version {hints?.version || version}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
