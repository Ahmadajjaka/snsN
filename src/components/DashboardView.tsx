import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  FlaskConical,
  MessageCircle,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { APPT_STATUS_META, LAB_STATUS_META, formatMoney, tr } from '../lib/i18n';
import { buildBalanceReminderText, buildLabReadyText, buildRecallCheckupText, buildWhatsAppUrl } from '../lib/whatsapp';
import type { Appointment, AppointmentStatus, CashboxTx, LabOrder, Lang, NavModule } from '../types';

interface DashboardData {
  kpis: {
    totalPatients: number;
    todayAppointments: number;
    waitingPatients: number;
    completedTreatments: number;
    todayRevenueUsd: number;
    monthlyRevenueUsd: number;
    totalRevenueUsd: number;
    totalExpensesUsd: number;
    netProfitUsd: number;
    outstandingDebtsUsd: number;
    overdueLabCount?: number;
    readyLabCount?: number;
    overdueInvoicesCount?: number;
  };
  monthlySeries: Array<{ month: string; label: string; revenue: number; expenses: number }>;
  apptStatuses: Array<{ status: AppointmentStatus; count: number }>;
  upcomingAppointments: Appointment[];
  recentOperations: CashboxTx[];
  alerts: {
    lowStockItems: Array<{ id: string; name: string; quantity: number; min_threshold: number; unit: string }>;
    expiringItems: Array<{ id: string; name: string; expiry_date: string; quantity: number }>;
    overdueLabCount?: number;
    readyLabCount?: number;
  };
}

interface RecallsData {
  daysThreshold: number;
  overduePayments: Array<{
    id: string;
    invoice_number: string;
    patient_id: string;
    issue_date: string;
    currency: string;
    remaining: number;
    remaining_usd: number;
    patient_name: string;
    patient_code: string;
    patient_phone: string;
  }>;
  overdueCheckups: Array<{
    id: string;
    patient_code: string;
    full_name: string;
    phone: string;
    last_visit: string;
    days_since_last_visit: number;
  }>;
  overdueLabOrders: LabOrder[];
}

interface DashboardViewProps {
  lang: Lang;
  onNavigate: (mod: NavModule) => void;
  onOpenPatient: (patientId: string) => void;
}

const PIE_COLORS: Record<string, string> = {
  Scheduled: '#174A78',
  Confirmed: '#2A7EC2',
  Arrived: '#E6A23C',
  'In Treatment': '#2E9D72',
  Completed: '#1D7856',
  Cancelled: '#D9534F',
  'No Show': '#8D99A6',
};

export function DashboardView({ lang, onNavigate, onOpenPatient }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [recalls, setRecalls] = useState<RecallsData | null>(null);
  const [recallTab, setRecallTab] = useState<'checkups' | 'payments' | 'labs'>('checkups');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<DashboardData>('/api/dashboard')
      .then(setData)
      .catch((e) => setError((e as Error).message));
    apiFetch<RecallsData>('/api/recalls?days=180')
      .then(setRecalls)
      .catch(() => setRecalls(null));
  }, []);

  if (error) {
    return (
      <div className="p-6 bg-[#FCECEB] border border-[#F5C5C3] rounded-lg text-sm text-[#B63E3A]">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-24 bg-white rounded-lg border border-[#E1E6EC] animate-pulse" />
        ))}
      </div>
    );
  }

  const { kpis } = data;
  const totalApptsCount = data.apptStatuses.reduce((s, r) => s + r.count, 0);
  const activeOrDone = data.apptStatuses
    .filter((s) => s.status !== 'Cancelled' && s.status !== 'No Show')
    .reduce((s, r) => s + r.count, 0);
  const attendancePct = totalApptsCount > 0 ? Math.round((activeOrDone / totalApptsCount) * 100) : 0;

  const kpiCards = [
    {
      label: tr(lang, 'إجمالي المرضى', 'Total Patients'),
      value: kpis.totalPatients.toLocaleString('en-US'),
      icon: Users,
      tone: 'text-[#174A78] bg-[#EAF1F8]',
      action: () => onNavigate('patients'),
    },
    {
      label: tr(lang, 'مواعيد اليوم', "Today's Appointments"),
      value: kpis.todayAppointments.toLocaleString('en-US'),
      icon: Calendar,
      tone: 'text-[#2A7EC2] bg-[#E8F3FB]',
      action: () => onNavigate('appointments'),
    },
    {
      label: tr(lang, 'المرضى المنتظرون', 'Waiting Patients'),
      value: kpis.waitingPatients.toLocaleString('en-US'),
      icon: Clock,
      tone: 'text-[#B57A1A] bg-[#FDF4E3]',
      action: () => onNavigate('appointments'),
    },
    {
      label: tr(lang, 'العلاجات المكتملة', 'Completed Treatments'),
      value: kpis.completedTreatments.toLocaleString('en-US'),
      icon: CheckCircle2,
      tone: 'text-[#2E9D72] bg-[#E6F6F0]',
      action: () => onNavigate('treatments'),
    },
    {
      label: tr(lang, 'إيرادات اليوم (محصّلة)', "Today's Revenue"),
      value: formatMoney(kpis.todayRevenueUsd, 'USD'),
      icon: DollarSign,
      tone: 'text-[#2E9D72] bg-[#E6F6F0]',
      action: () => onNavigate('finance'),
    },
    {
      label: tr(lang, 'الإيرادات الشهرية', 'Monthly Revenue'),
      value: formatMoney(kpis.monthlyRevenueUsd, 'USD'),
      icon: TrendingUp,
      tone: 'text-[#174A78] bg-[#EAF1F8]',
      action: () => onNavigate('finance'),
    },
    {
      label: tr(lang, 'المصروفات', 'Expenses'),
      value: formatMoney(kpis.totalExpensesUsd, 'USD'),
      icon: Wallet,
      tone: 'text-[#B57A1A] bg-[#FDF4E3]',
      action: () => onNavigate('finance'),
    },
    {
      label: tr(lang, 'الديون المستحقة', 'Outstanding Debts'),
      value: formatMoney(kpis.outstandingDebtsUsd, 'USD'),
      icon: AlertCircle,
      tone: 'text-[#D9534F] bg-[#FCECEB]',
      action: () => onNavigate('finance'),
    },
  ];

  return (
    <div className="space-y-3.5">
      {kpis.totalPatients === 0 && (
        <div className="bg-white rounded-md border border-[#D8E0E8] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0F2A5C]">
              {tr(lang, 'قاعدة بيانات جاهزة ونظيفة — بدون أي بيانات تجريبية', 'Clean Clinic Database Ready')}
            </h2>
            <p className="text-xs text-[#52606D] mt-0.5">
              {tr(
                lang,
                'ابدأ بتسجيل أول مريض أو مراجعة قائمة الخدمات والأسعار.',
                'Add your first patient or configure your service catalog and pricing.',
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('patients')}
              className="h-8 px-3.5 rounded bg-[#174A78] hover:bg-[#123A5E] text-white text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {tr(lang, 'إضافة مريض', 'Add Patient')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('treatments')}
              className="h-8 px-3.5 rounded border border-[#D8E0E8] bg-white hover:bg-[#EEF2F6] text-[#0F2A5C] text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {tr(lang, 'الخدمات والأسعار', 'Service Catalog')}
            </button>
          </div>
        </div>
      )}

      {/* Unified Compact Clinical KPI Ledger Strip */}
      <div className="bg-white rounded-md border border-[#D8E0E8] overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 divide-y md:divide-y-0 divide-[#E5EBF0]">
          {kpiCards.map((card, idx) => (
            <button
              key={card.label}
              type="button"
              onClick={card.action}
              className={`text-start px-3.5 py-2.5 hover:bg-[#F5F8FB] transition-colors cursor-pointer min-w-0 ${
                idx > 0 ? (lang === 'ar' ? 'xl:border-r md:border-r border-[#E5EBF0]' : 'xl:border-l md:border-l border-[#E5EBF0]') : ''
              } ${idx >= 4 ? 'md:border-t xl:border-t-0 border-[#E5EBF0]' : ''}`}
            >
              <div className="text-[11px] text-[#52606D] truncate">{card.label}</div>
              <div className="mt-1 text-lg font-bold text-[#1F2933] font-mono tabular-nums truncate">
                {card.value}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className="lg:col-span-8 bg-white rounded-md border border-[#D8E0E8] p-4">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-sm font-semibold text-[#0F2A5C]">
              {tr(lang, 'الإيرادات والمصروفات (آخر 6 أشهر)', 'Revenue & Expenses (Last 6 Months)')}
            </h2>
            <div className="flex items-center gap-4 text-[11px] text-[#52606D]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#174A78]" />
                {tr(lang, 'المقبوضات', 'Collected')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#C7A76C]" />
                {tr(lang, 'المصروفات', 'Expenses')}
              </span>
            </div>
          </div>
          <div className="h-[220px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlySeries} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EEF3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#52606D', fontSize: 11 }} axisLine={{ stroke: '#D8E0E8' }} tickLine={false} />
                <YAxis tick={{ fill: '#52606D', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value: unknown) => formatMoney(Number(value), 'USD')}
                  contentStyle={{ borderRadius: 4, border: '1px solid #D8E0E8', fontSize: 12 }}
                />
                <Bar dataKey="revenue" fill="#174A78" radius={[3, 3, 0, 0]} maxBarSize={32} />
                <Bar dataKey="expenses" fill="#C7A76C" radius={[3, 3, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-md border border-[#D8E0E8] p-4 flex flex-col">
          <h2 className="text-sm font-semibold text-[#0F2A5C] mb-1">
            {tr(lang, 'حالة المواعيد', 'Appointment Status')}
          </h2>
          <div className="relative h-[160px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.apptStatuses}
                  dataKey="count"
                  nameKey="status"
                  innerRadius={48}
                  outerRadius={70}
                  paddingAngle={2}
                >
                  {data.apptStatuses.map((entry) => (
                    <Cell key={entry.status} fill={PIE_COLORS[entry.status] || '#8CA0B5'} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 4, border: '1px solid #D8E0E8', fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold text-[#0F2A5C] font-mono tabular-nums">{attendancePct}%</span>
              <span className="text-[10.5px] text-[#52606D]">{tr(lang, 'الالتزام', 'Fulfillment')}</span>
            </div>
          </div>
          <div className="mt-2 space-y-1 text-[11.5px]">
            {data.apptStatuses.slice(0, 5).map((st) => {
              const meta = APPT_STATUS_META[st.status];
              return (
                <div key={st.status} className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[#5B6877]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: PIE_COLORS[st.status] || '#8CA0B5' }} />
                    {lang === 'ar' ? meta?.ar || st.status : meta?.en || st.status}
                  </span>
                  <span className="font-mono font-semibold text-[#29323D] tabular-nums">{st.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Tables Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className="lg:col-span-7 bg-white rounded-md border border-[#D8E0E8] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#D8E0E8] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F2A5C]">
              {tr(lang, 'المواعيد القادمة', 'Upcoming Appointments')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="text-xs font-medium text-[#174A78] hover:underline cursor-pointer"
            >
              {tr(lang, 'عرض الجدول الكامل', 'View Schedule')}
            </button>
          </div>
          {data.upcomingAppointments.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#52606D]">
              {tr(lang, 'لا توجد مواعيد قادمة مسجلة حالياً.', 'No upcoming appointments scheduled.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F5F7FA] text-[11px] text-[#52606D] border-b border-[#D8E0E8]">
                    <th className={`py-2 px-3.5 font-medium ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المريض', 'Patient')}</th>
                    <th className={`py-2 px-3.5 font-medium ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الإجراء', 'Treatment')}</th>
                    <th className={`py-2 px-3.5 font-medium ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الموعد', 'Time')}</th>
                    <th className={`py-2 px-3.5 font-medium ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'الحالة', 'Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.upcomingAppointments.map((a) => {
                    const meta = APPT_STATUS_META[a.status];
                    return (
                      <tr key={a.id} className="border-b border-[#EEF2F6] last:border-b-0 hover:bg-[#F7F9FC]">
                        <td className="py-1.5 px-3.5">
                          <button
                            type="button"
                            onClick={() => onOpenPatient(a.patient_id)}
                            className="font-medium text-[#174A78] hover:underline cursor-pointer text-start"
                          >
                            {a.patient_name}
                          </button>
                          <div className="text-[10.5px] text-[#6B7A8C] font-mono tabular-nums">{a.patient_code}</div>
                        </td>
                        <td className="py-1.5 px-3.5 text-[#1F2933]">{a.treatment_type}</td>
                        <td className="py-1.5 px-3.5 text-[11px] text-[#52606D] font-mono tabular-nums" dir="ltr">
                          {a.start_datetime.slice(5, 10)} · {a.start_datetime.slice(11, 16)}
                        </td>
                        <td className={`py-1.5 px-3.5 text-[11px] font-medium ${meta?.color || 'text-[#52606D]'} ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                          {lang === 'ar' ? meta?.ar || a.status : meta?.en || a.status}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-3.5">
          {/* Recent Operations */}
          <div className="bg-white rounded-md border border-[#D8E0E8] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#D8E0E8] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F2A5C]">
                {tr(lang, 'آخر العمليات المالية', 'Recent Operations')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="text-xs font-medium text-[#174A78] hover:underline cursor-pointer"
              >
                {tr(lang, 'الصندوق', 'Ledger')}
              </button>
            </div>
            <div className="divide-y divide-[#F0F2F5]">
              {data.recentOperations.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#5B6877]">
                  {tr(lang, 'لا توجد عمليات مالية مسجلة بعد.', 'No financial operations recorded yet.')}
                </div>
              ) : (
                data.recentOperations.slice(0, 5).map((tx) => (
                  <div key={tx.id} className="px-5 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {tx.tx_type === 'income' ? (
                        <ArrowDownLeft className="w-4 h-4 text-[#2E9D72] shrink-0" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-[#D9534F] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#29323D] truncate">{tx.description}</div>
                        <div className="text-[11px] text-[#8A97A8] font-mono">{tx.tx_date}</div>
                      </div>
                    </div>
                    <div
                      className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${
                        tx.tx_type === 'income' ? 'text-[#2E9D72]' : 'text-[#D9534F]'
                      }`}
                    >
                      {tx.tx_type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amount, tx.currency)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Inventory Alerts */}
          {(data.alerts.lowStockItems.length > 0 || data.alerts.expiringItems.length > 0) && (
            <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-sm font-semibold text-[#29323D]">
                  {tr(lang, 'تنبيهات المخزون والصلاحية', 'Stock & Expiry Alerts')}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="text-xs text-[#174A78] hover:underline cursor-pointer"
                >
                  {tr(lang, 'إدارة المخزون', 'Manage')}
                </button>
              </div>
              <div className="space-y-1.5 text-xs">
                {data.alerts.lowStockItems.map((it) => (
                  <div key={it.id} className="flex items-center justify-between text-[#B57A1A]">
                    <span className="truncate">{it.name}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {it.quantity} / {it.min_threshold} {it.unit}
                    </span>
                  </div>
                ))}
                {data.alerts.expiringItems.map((it) => (
                  <div key={`exp_${it.id}`} className="flex items-center justify-between text-[#D9534F]">
                    <span className="truncate">{it.name} ({tr(lang, 'انتهاء', 'Exp')})</span>
                    <span className="font-mono tabular-nums shrink-0">{it.expiry_date}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recalls & Follow-Up Alerts */}
      {recalls &&
        (recalls.overdueCheckups.length > 0 ||
          recalls.overduePayments.length > 0 ||
          recalls.overdueLabOrders.length > 0) && (
          <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E1E6EC] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-[#174A78]" />
                <h2 className="text-sm font-semibold text-[#0F2A5C]">
                  {tr(lang, 'المتابعات والتنبيهات التلقائية (فحوصات · ذمم · مختبر)', 'Recall & Follow-Up Alerts')}
                </h2>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md text-xs">
                <button
                  type="button"
                  onClick={() => setRecallTab('checkups')}
                  className={`px-3 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                    recallTab === 'checkups' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
                  }`}
                >
                  {tr(lang, 'فحوصات متأخرة', 'Overdue Checkups')} ({recalls.overdueCheckups.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRecallTab('payments')}
                  className={`px-3 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                    recallTab === 'payments' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
                  }`}
                >
                  {tr(lang, 'أرصدة غير مدفوعة', 'Unpaid Balances')} ({recalls.overduePayments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRecallTab('labs')}
                  className={`px-3 py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                    recallTab === 'labs' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
                  }`}
                >
                  {tr(lang, 'المختبر (متأخر / جاهز)', 'Lab Due / Ready')} ({recalls.overdueLabOrders.length})
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#F0F2F5] max-h-72 overflow-y-auto">
              {recallTab === 'checkups' &&
                (recalls.overdueCheckups.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5B6877]">
                    {tr(lang, 'لا يوجد مرضى متأخرون عن الفحص الدوري حالياً.', 'No patients overdue for checkup.')}
                  </div>
                ) : (
                  recalls.overdueCheckups.slice(0, 12).map((c) => {
                    const waUrl = c.phone
                      ? buildWhatsAppUrl(
                          c.phone,
                          buildRecallCheckupText({
                            lang,
                            clinicName: tr(lang, 'عيادة د. ميسم لطب وتجميل الأسنان', 'DR MAYSAM Dental Clinic'),
                            patientName: c.full_name,
                            daysSinceLastVisit: c.days_since_last_visit,
                          }),
                        )
                      : null;
                    return (
                      <div key={c.id} className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#FAFBFD]">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenPatient(c.id)}
                            className="text-xs font-semibold text-[#174A78] hover:underline cursor-pointer"
                          >
                            {c.full_name}
                          </button>
                          <div className="text-[11px] text-[#5B6877] tabular-nums">
                            {c.patient_code} · {tr(lang, 'آخر زيارة:', 'Last visit:')} {c.last_visit} ({c.days_since_last_visit}{' '}
                            {tr(lang, 'يوم', 'days')})
                          </div>
                        </div>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#BFE6D7] bg-[#EAF7F2] text-[#227A58] hover:bg-[#DCF1E8] text-xs font-medium shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>{tr(lang, 'تذكير واتساب', 'Recall WA')}</span>
                          </a>
                        )}
                      </div>
                    );
                  })
                ))}

              {recallTab === 'payments' &&
                (recalls.overduePayments.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5B6877]">
                    {tr(lang, 'لا توجد فواتير بأرصدة مستحقة حالياً.', 'No unpaid invoice balances.')}
                  </div>
                ) : (
                  recalls.overduePayments.slice(0, 12).map((inv) => {
                    const waUrl = inv.patient_phone
                      ? buildWhatsAppUrl(
                          inv.patient_phone,
                          buildBalanceReminderText({
                            lang,
                            clinicName: tr(lang, 'عيادة د. ميسم لطب وتجميل الأسنان', 'DR MAYSAM Dental Clinic'),
                            patientName: inv.patient_name,
                            invoiceNumber: inv.invoice_number,
                            remainingText: formatMoney(inv.remaining, inv.currency as 'USD' | 'SYP' | 'EUR'),
                          }),
                        )
                      : null;
                    return (
                      <div key={inv.id} className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#FAFBFD]">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenPatient(inv.patient_id)}
                            className="text-xs font-semibold text-[#174A78] hover:underline cursor-pointer"
                          >
                            {inv.patient_name}
                          </button>
                          <div className="text-[11px] text-[#5B6877] tabular-nums">
                            {inv.invoice_number} · {inv.issue_date} ·{' '}
                            <span className="font-mono font-semibold text-[#D9534F]">
                              {formatMoney(inv.remaining, inv.currency as 'USD' | 'SYP' | 'EUR')}
                            </span>
                          </div>
                        </div>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#BFE6D7] bg-[#EAF7F2] text-[#227A58] hover:bg-[#DCF1E8] text-xs font-medium shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>{tr(lang, 'تذكير دفع', 'Remind WA')}</span>
                          </a>
                        )}
                      </div>
                    );
                  })
                ))}

              {recallTab === 'labs' &&
                (recalls.overdueLabOrders.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5B6877]">
                    {tr(lang, 'لا توجد طلبات مخبرية متأخرة أو جاهزة للتركيب.', 'No overdue or ready lab orders.')}
                  </div>
                ) : (
                  recalls.overdueLabOrders.slice(0, 12).map((lo) => {
                    const meta = LAB_STATUS_META[lo.status];
                    const waUrl = lo.patient_phone
                      ? buildWhatsAppUrl(
                          lo.patient_phone,
                          buildLabReadyText({
                            lang,
                            clinicName: tr(lang, 'عيادة د. ميسم لطب وتجميل الأسنان', 'DR MAYSAM Dental Clinic'),
                            patientName: lo.patient_name || '',
                            workType: lo.work_type,
                            toothFdi: lo.tooth_fdi,
                          }),
                        )
                      : null;
                    return (
                      <div key={lo.id} className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#FAFBFD]">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onOpenPatient(lo.patient_id)}
                              className="text-xs font-semibold text-[#174A78] hover:underline cursor-pointer"
                            >
                              {lo.patient_name}
                            </button>
                            <span className={`text-[11px] font-medium ${meta?.color || 'text-[#5B6877]'}`}>
                              {meta ? meta[lang] : lo.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5B6877] tabular-nums">
                            {lo.lab_order_number} · {lo.work_type} {lo.tooth_fdi ? `(#${lo.tooth_fdi})` : ''} · {lo.lab_name} ·{' '}
                            {tr(lang, 'الاستحقاق:', 'Due:')} {lo.due_date || '—'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {waUrl && lo.status === 'received' && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#BFE6D7] bg-[#EAF7F2] text-[#227A58] hover:bg-[#DCF1E8] text-xs font-medium"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>{tr(lang, 'جاهز للتركيب', 'Notify WA')}</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onNavigate('lab_orders')}
                            className="text-xs font-medium text-[#174A78] hover:underline cursor-pointer"
                          >
                            {tr(lang, 'عرض', 'Open')}
                          </button>
                        </div>
                      </div>
                    );
                  })
                ))}
            </div>
          </div>
        )}
    </div>
  );
}
