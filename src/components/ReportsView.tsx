import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarRange, Download, Printer } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportRowsToCsv, formatMoney, tr } from '../lib/i18n';
import type { Lang } from '../types';

interface ReportsData {
  range?: { from: string; to: string };
  summary?: {
    collectedUsd: number;
    expensesUsd: number;
    labExpensesUsd: number;
    netProfitUsd: number;
    profitMarginPct: number;
    invoicesIssuedUsd: number;
    receivablesUsd: number;
    cancelledInvoicesCount: number;
  };
  monthlyFinance: Array<{ month: string; income: number; expenses: number }>;
  expensesByCategory?: Array<{ category: string; count: number; total_usd: number }>;
  treatmentsByCategory: Array<{ category: string; count: number; revenue: number }>;
  debts: Array<{ invoice_number: string; patient_name: string; patient_code: string; phone: string; total: number; paid_amount: number; remaining: number; currency: string; remaining_usd: number }>;
  patientsList: Array<{ patient_code: string; full_name: string; gender: string; phone: string; birth_date: string }>;
  inventoryReport: Array<{ sku: string; name: string; category: string; quantity: number; min_threshold: number; unit_cost_usd: number; expiry_date: string }>;
}

export function ReportsView({ lang, onNotify }: { lang: Lang; onNotify: (m: string, t?: 'success' | 'error') => void }) {
  const [tab, setTab] = useState<'finance' | 'treatments' | 'debts' | 'patients' | 'inventory'>('finance');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<ReportsData | null>(null);

  const load = async (f = fromDate, t = toDate) => {
    try {
      const qs = new URLSearchParams();
      if (f) qs.set('from', f);
      if (t) qs.set('to', t);
      const res = await apiFetch<ReportsData>(`/api/reports${qs.toString() ? `?${qs.toString()}` : ''}`);
      setData(res);
    } catch (e) {
      onNotify((e as Error).message, 'error');
    }
  };

  useEffect(() => {
    load(fromDate, toDate);
  }, [fromDate, toDate]);

  const applyPreset = (preset: 'month' | 'quarter' | 'year' | 'all') => {
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'month') {
      setFromDate(`${todayIso.slice(0, 7)}-01`);
      setToDate(todayIso);
    } else if (preset === 'quarter') {
      const d = new Date(now.getTime() - 90 * 86_400_000).toISOString().slice(0, 10);
      setFromDate(d);
      setToDate(todayIso);
    } else {
      setFromDate(`${now.getFullYear()}-01-01`);
      setToDate(todayIso);
    }
  };

  if (!data) return <div className="h-60 bg-white rounded-lg border border-[#E1E6EC] animate-pulse" />;

  const summary = data.summary || {
    collectedUsd: 0,
    expensesUsd: 0,
    labExpensesUsd: 0,
    netProfitUsd: 0,
    profitMarginPct: 0,
    invoicesIssuedUsd: 0,
    receivablesUsd: 0,
    cancelledInvoicesCount: 0,
  };

  const handleExportCsv = () => {
    if (tab === 'finance') {
      exportRowsToCsv(
        'drmaysam_finance_report.csv',
        ['Month', 'Income USD', 'Expenses USD', 'Net USD'],
        data.monthlyFinance.map((r) => [r.month, r.income, r.expenses, Number((r.income - r.expenses).toFixed(2))]),
      );
    } else if (tab === 'treatments') {
      exportRowsToCsv('drmaysam_treatments_report.csv', ['Category', 'Count', 'Revenue'], data.treatmentsByCategory.map((r) => [r.category, r.count, r.revenue]));
    } else if (tab === 'debts') {
      exportRowsToCsv('drmaysam_debts_report.csv', ['Invoice', 'Patient', 'Phone', 'Remaining', 'Currency'], data.debts.map((r) => [r.invoice_number, r.patient_name, r.phone, r.remaining, r.currency]));
    } else if (tab === 'patients') {
      exportRowsToCsv('drmaysam_patients_report.csv', ['Code', 'Name', 'Gender', 'Phone', 'Birth Date'], data.patientsList.map((r) => [r.patient_code, r.full_name, r.gender, r.phone, r.birth_date]));
    } else {
      exportRowsToCsv('drmaysam_inventory_report.csv', ['SKU', 'Item', 'Category', 'Quantity', 'Min Threshold', 'Unit Cost USD', 'Expiry'], data.inventoryReport.map((r) => [r.sku, r.name, r.category, r.quantity, r.min_threshold, r.unit_cost_usd, r.expiry_date]));
    }
    onNotify(tr(lang, 'تم تصدير التقرير بصيغة Excel/CSV.', 'Report exported as Excel-ready CSV.'));
  };

  return (
    <div className="space-y-4">
      {/* Date-Range Filter Bar */}
      <div className="no-print bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <CalendarRange className="w-4 h-4 text-[#174A78]" />
          <label className="text-[#5B6877]">{tr(lang, 'من', 'From')}</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-[#E1E6EC] font-mono text-xs"
          />
          <label className="text-[#5B6877]">{tr(lang, 'إلى', 'To')}</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-[#E1E6EC] font-mono text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { k: 'month', ar: 'هذا الشهر', en: 'This Month' },
              { k: 'quarter', ar: 'آخر 90 يوم', en: 'Last 90d' },
              { k: 'year', ar: 'هذا العام', en: 'This Year' },
              { k: 'all', ar: 'كل الفترات', en: 'All Time' },
            ] as const
          ).map((p) => (
            <button
              key={p.k}
              type="button"
              onClick={() => applyPreset(p.k)}
              className="h-8 px-2.5 rounded border border-[#E1E6EC] bg-[#FAFBFD] hover:border-[#174A78] text-[11px] font-medium text-[#29323D] cursor-pointer"
            >
              {p[lang]}
            </button>
          ))}
        </div>
      </div>

      {/* Profit & Loss Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'الإيرادات المحصّلة', 'Collected Revenue')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#2E9D72] tabular-nums">
            {formatMoney(summary.collectedUsd, 'USD')}
          </div>
          <div className="text-[11px] text-[#8A97A8] mt-1 tabular-nums">
            {tr(lang, 'المفوتر:', 'Billed:')} {formatMoney(summary.invoicesIssuedUsd, 'USD')}
          </div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'إجمالي المصروفات', 'Total Expenses')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#B57A1A] tabular-nums">
            {formatMoney(summary.expensesUsd, 'USD')}
          </div>
          <div className="text-[11px] text-[#8A97A8] mt-1 tabular-nums">
            {tr(lang, 'منها مخبر:', 'Lab fees:')} {formatMoney(summary.labExpensesUsd, 'USD')}
          </div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'صافي الربح', 'Net Profit')}</div>
          <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${summary.netProfitUsd >= 0 ? 'text-[#174A78]' : 'text-[#D9534F]'}`}>
            {formatMoney(summary.netProfitUsd, 'USD')}
          </div>
          <div className="text-[11px] text-[#8A97A8] mt-1 tabular-nums">
            {tr(lang, 'الهامش:', 'Margin:')} {summary.profitMarginPct}%
          </div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'الذمم غير المحصّلة', 'Open Receivables')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#D9534F] tabular-nums">
            {formatMoney(summary.receivablesUsd, 'USD')}
          </div>
          <div className="text-[11px] text-[#8A97A8] mt-1 tabular-nums">
            {tr(lang, 'فواتير ملغاة:', 'Cancelled inv:')} {summary.cancelledInvoicesCount}
          </div>
        </div>
      </div>

      {/* Tabs + Export Controls */}
      <div className="no-print bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md overflow-x-auto">
          {(
            [
              { k: 'finance', ar: 'التقرير المالي', en: 'Financial' },
              { k: 'treatments', ar: 'العلاجات', en: 'Treatments' },
              { k: 'debts', ar: 'الديون المستحقة', en: 'Debts' },
              { k: 'patients', ar: 'المرضى', en: 'Patients' },
              { k: 'inventory', ar: 'المخزون', en: 'Inventory' },
            ] as const
          ).map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => setTab(t.k)}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${tab === t.k ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'}`}
            >
              {t[lang]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={handleExportCsv} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2E9D72] text-white rounded-md cursor-pointer">
            <Download className="w-3.5 h-3.5" />
            <span>{tr(lang, 'تصدير Excel / CSV', 'Export CSV')}</span>
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer">
            <Printer className="w-3.5 h-3.5" />
            <span>{tr(lang, 'طباعة / PDF', 'Print PDF')}</span>
          </button>
        </div>
      </div>

      {tab === 'finance' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-5">
          <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'التدفق النقدي والإيرادات الشهرية', 'Monthly Revenue & Cashflow')}</h3>
          <div className="h-[280px]" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlyFinance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EEF3" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: '#5B6877', fontSize: 12 }} />
                <YAxis tick={{ fill: '#5B6877', fontSize: 11 }} />
                <Tooltip formatter={(v: unknown) => formatMoney(Number(v), 'USD')} />
                <Bar dataKey="income" fill="#174A78" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" fill="#C7A76C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {data.expensesByCategory && data.expensesByCategory.length > 0 && (
            <div className="pt-4 border-t border-[#E1E6EC]">
              <h4 className="text-xs font-bold text-[#0F2A5C] mb-2">{tr(lang, 'تفصيل المصروفات حسب الفئة', 'Expenses Breakdown by Category')}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                {data.expensesByCategory.map((ex) => (
                  <div key={ex.category} className="p-2.5 rounded border border-[#E1E6EC] bg-[#FAFBFD] flex items-center justify-between gap-2">
                    <span className="font-medium text-[#29323D] truncate">{ex.category}</span>
                    <span className="font-mono font-bold text-[#B57A1A] tabular-nums shrink-0">{formatMoney(ex.total_usd, 'USD')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'treatments' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الفئة العلاجية', 'Category')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'العدد', 'Count')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'الإيرادات المسجلة', 'Revenue')}</th>
              </tr>
            </thead>
            <tbody>
              {data.treatmentsByCategory.map((r) => (
                <tr key={r.category} className="border-b border-[#F0F2F5]">
                  <td className="py-3 px-4 font-semibold">{r.category}</td>
                  <td className="py-3 px-4 text-center font-mono">{r.count}</td>
                  <td className={`py-3 px-4 font-mono tabular-nums font-bold text-[#174A78] ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(r.revenue, 'USD')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'debts' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'رقم الفاتورة', 'Invoice')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المريض', 'Patient')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الهاتف', 'Phone')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'المبلغ المتبقي', 'Remaining')}</th>
              </tr>
            </thead>
            <tbody>
              {data.debts.map((d) => (
                <tr key={d.invoice_number} className="border-b border-[#F0F2F5]">
                  <td className="py-3 px-4 font-mono">{d.invoice_number}</td>
                  <td className="py-3 px-4 font-medium">{d.patient_name}</td>
                  <td className="py-3 px-4 font-mono" dir="ltr">{d.phone}</td>
                  <td className={`py-3 px-4 font-mono font-bold text-[#D9534F] tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(d.remaining, d.currency as 'USD' | 'EUR' | 'SYP')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'patients' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الرقم', 'Code')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الاسم', 'Name')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الهاتف', 'Phone')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الميلاد', 'Birth Date')}</th>
              </tr>
            </thead>
            <tbody>
              {data.patientsList.map((p) => (
                <tr key={p.patient_code} className="border-b border-[#F0F2F5]">
                  <td className="py-3 px-4 font-mono">{p.patient_code}</td>
                  <td className="py-3 px-4 font-medium">{p.full_name}</td>
                  <td className="py-3 px-4 font-mono" dir="ltr">{p.phone}</td>
                  <td className="py-3 px-4 font-mono text-[#5B6877]">{p.birth_date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المادة', 'Item')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'الكمية', 'Qty')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'الحد الأدنى', 'Min')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الصلاحية', 'Expiry')}</th>
              </tr>
            </thead>
            <tbody>
              {data.inventoryReport.map((i) => (
                <tr key={i.sku} className="border-b border-[#F0F2F5]">
                  <td className="py-3 px-4 font-medium">{i.name}</td>
                  <td className="py-3 px-4 text-center font-mono font-bold">{i.quantity}</td>
                  <td className="py-3 px-4 text-center font-mono text-[#5B6877]">{i.min_threshold}</td>
                  <td className="py-3 px-4 font-mono">{i.expiry_date || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
