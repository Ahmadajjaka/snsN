import { useEffect, useState } from 'react';
import { Ban, ChevronLeft, ChevronRight, MessageCircle, Plus, Printer, Search, Trash2 } from 'lucide-react';
import type { FieldPresetsMap } from '../../shared/presets';
import { apiFetch } from '../lib/api';
import { formatMoney, formatShortDate, tr } from '../lib/i18n';
import { buildBalanceReminderText, buildWhatsAppUrl } from '../lib/whatsapp';
import type { CashboxTx, CurrencyCode, Expense, Invoice, Lang, Patient, Payment, PrintDocPayload, VisitClassification } from '../types';
import { PatientSearchPicker } from './PatientSearchPicker';
import PresetChips from './PresetChips';

interface FinanceSummary {
  totals: {
    collectedUsd: number;
    expensesUsd: number;
    cashboxBalanceUsd: number;
    receivablesUsd: number;
  };
  counts?: {
    invoices: number;
    payments: number;
    expenses: number;
  };
  filteredCounts?: {
    invoices: number;
    payments: number;
    expenses: number;
  };
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  cashbox: CashboxTx[];
  rates: Record<CurrencyCode, number>;
}

interface FinanceViewProps {
  lang: Lang;
  patients: Patient[];
  presets?: FieldPresetsMap;
  onPrint: (doc: PrintDocPayload) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function FinanceView({ lang, patients, presets, onPrint, onNotify }: FinanceViewProps) {
  const PAGE_SIZE = 50;
  const [tab, setTab] = useState<'invoices' | 'payments' | 'expenses' | 'cashbox'>('invoices');
  const [data, setData] = useState<FinanceSummary | null>(null);
  const [invOpen, setInvOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [expOpen, setExpOpen] = useState(false);
  const [visitClass, setVisitClass] = useState<VisitClassification | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [refundAmount, setRefundAmount] = useState(0);
  const [cancelling, setCancelling] = useState(false);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid' | 'cancelled'>('all');
  const [invPage, setInvPage] = useState(0);
  const [payPage, setPayPage] = useState(0);
  const [expPage, setExpPage] = useState(0);

  const [invForm, setInvForm] = useState({
    patientId: patients[0]?.id || '',
    docType: 'invoice' as 'invoice' | 'estimate',
    issueDate: new Date().toISOString().slice(0, 10),
    currency: 'USD' as CurrencyCode,
    discount: 0,
    notes: '',
    items: [{ description: '', qty: 1, unitPrice: 80 }],
  });

  const [payForm, setPayForm] = useState({
    patientId: patients[0]?.id || '',
    invoiceId: '',
    amount: 50,
    currency: 'USD' as CurrencyCode,
    method: 'cash' as 'cash' | 'card' | 'transfer',
    paymentDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const [expForm, setExpForm] = useState({
    category: 'مواد طبية',
    description: '',
    supplierName: '',
    amount: 100,
    currency: 'USD' as CurrencyCode,
    expenseDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setInvPage(0);
      setPayPage(0);
      setExpPage(0);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = async () => {
    try {
      const qs = new URLSearchParams({
        q: debouncedSearch,
        status: statusFilter,
        limit: String(PAGE_SIZE),
        invOffset: String(invPage * PAGE_SIZE),
        payOffset: String(payPage * PAGE_SIZE),
        expOffset: String(expPage * PAGE_SIZE),
      });
      const res = await apiFetch<FinanceSummary>(`/api/finance/summary?${qs.toString()}`);
      setData(res);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  useEffect(() => {
    load();
  }, [debouncedSearch, statusFilter, invPage, payPage, expPage]);

  useEffect(() => {
    if (!invOpen || !invForm.patientId) {
      setVisitClass(null);
      return;
    }
    let cancelled = false;
    apiFetch<VisitClassification>(
      `/api/patients/${invForm.patientId}/visit-classification?date=${encodeURIComponent(invForm.issueDate)}`,
    )
      .then((res) => {
        if (!cancelled) setVisitClass(res);
      })
      .catch(() => {
        if (!cancelled) setVisitClass(null);
      });
    return () => {
      cancelled = true;
    };
  }, [invOpen, invForm.patientId, invForm.issueDate]);

  const applyVisitClassToInvoice = () => {
    if (!visitClass || !data) return;
    const rate = data.rates?.[invForm.currency] || 1;
    const unitPrice = Math.round(visitClass.suggestedPriceUsd * rate * 100) / 100;
    const daysText = visitClass.isFirstVisit
      ? tr(lang, 'أول زيارة', 'First visit')
      : tr(lang, `بعد ${visitClass.daysSinceLastVisit} يوم`, `after ${visitClass.daysSinceLastVisit}d`);
    const description = `${lang === 'ar' ? visitClass.labelAr : visitClass.labelEn} (${daysText})`;
    setInvForm((f) => {
      const hasOnlyBlank = f.items.length === 1 && !f.items[0].description.trim();
      return {
        ...f,
        items: hasOnlyBlank ? [{ description, qty: 1, unitPrice }] : [...f.items, { description, qty: 1, unitPrice }],
      };
    });
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({
          ...invForm,
          discount: Number(invForm.discount),
          items: invForm.items.filter((i) => i.description.trim()).map((i) => ({ ...i, qty: Number(i.qty), unitPrice: Number(i.unitPrice) })),
        }),
      });
      setInvOpen(false);
      load();
      onNotify(tr(lang, 'تم إصدار الفاتورة بنجاح.', 'Invoice created.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          ...payForm,
          invoiceId: payForm.invoiceId || null,
          amount: Number(payForm.amount),
        }),
      });
      setPayOpen(false);
      load();
      onNotify(tr(lang, 'تم تسجيل سند القبض وتحديث الصندوق.', 'Payment recorded & cashbox updated.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({ ...expForm, amount: Number(expForm.amount) }),
      });
      setExpOpen(false);
      setExpForm({ category: 'مواد طبية', description: '', supplierName: '', amount: 100, currency: 'USD', expenseDate: new Date().toISOString().slice(0, 10), notes: '' });
      load();
      onNotify(tr(lang, 'تم تسجيل المصروف.', 'Expense recorded.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      await apiFetch(`/api/expenses/${id}`, { method: 'DELETE' });
      load();
      onNotify(tr(lang, 'تم حذف المصروف.', 'Expense removed.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  if (!data) {
    return <div className="h-48 bg-white rounded-lg border border-[#E1E6EC] animate-pulse" />;
  }

  return (
    <div className="space-y-4">
      {/* Collected vs Receivables Separation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'الأموال المحصّلة فعلياً', 'Collected Cash')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#2E9D72] tabular-nums">{formatMoney(data.totals.collectedUsd, 'USD')}</div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'المصروفات', 'Total Expenses')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#B57A1A] tabular-nums">{formatMoney(data.totals.expensesUsd, 'USD')}</div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'صافي صندوق العيادة', 'Cashbox Balance')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#174A78] tabular-nums">{formatMoney(data.totals.cashboxBalanceUsd, 'USD')}</div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'الديون غير المحصّلة', 'Unpaid Receivables')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#D9534F] tabular-nums">{formatMoney(data.totals.receivablesUsd, 'USD')}</div>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md overflow-x-auto">
          {(
            [
              { key: 'invoices', ar: 'الفواتير والتقديرات', en: 'Invoices' },
              { key: 'payments', ar: 'سندات القبض', en: 'Receipts' },
              { key: 'expenses', ar: 'المصروفات', en: 'Expenses' },
              { key: 'cashbox', ar: 'حركة الصندوق', en: 'Cashbox' },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                tab === t.key ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'
              }`}
            >
              {t[lang]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono text-[#5B6877] hidden md:inline" dir="ltr">
            1 USD = {data.rates.EUR} EUR · {data.rates.SYP.toLocaleString()} SYP
          </span>
          <button type="button" onClick={() => setInvOpen(true)} className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>{tr(lang, 'فاتورة', 'Invoice')}</span>
          </button>
          <button type="button" onClick={() => setPayOpen(true)} className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-[#2E9D72] text-white rounded-md cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>{tr(lang, 'سند قبض', 'Payment')}</span>
          </button>
          <button type="button" onClick={() => setExpOpen(true)} className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-[#FBF5E8] text-[#8E6F36] border border-[#E8D7B2] rounded-md cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>{tr(lang, 'مصروف', 'Expense')}</span>
          </button>
        </div>
      </div>

      {/* Search & Status Filter Bar */}
      {tab !== 'cashbox' && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search
              className={`w-4 h-4 text-[#8A97A8] absolute top-1/2 -translate-y-1/2 ${
                lang === 'ar' ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'expenses'
                  ? tr(lang, 'بحث في المصروفات أو الموردين...', 'Search expenses or suppliers...')
                  : tr(lang, 'بحث باسم المريض أو رقم الملف أو الفاتورة...', 'Search patient, file code, or invoice...')
              }
              className={`w-full h-10 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs focus:outline-none focus:border-[#174A78] ${
                lang === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>

          {tab === 'invoices' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all', ar: 'الكل', en: 'All' },
                  { key: 'unpaid', ar: 'غير مدفوعة', en: 'Unpaid' },
                  { key: 'partial', ar: 'جزئي', en: 'Partial' },
                  { key: 'paid', ar: 'مدفوعة', en: 'Paid' },
                  { key: 'cancelled', ar: 'ملغاة', en: 'Cancelled' },
                ] as const
              ).map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st.key);
                    setInvPage(0);
                  }}
                  className={`h-9 px-3 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                    statusFilter === st.key
                      ? 'bg-[#174A78] text-white border-[#174A78]'
                      : 'bg-white text-[#5B6877] border-[#E1E6EC] hover:border-[#174A78]'
                  }`}
                >
                  {st[lang]}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tables */}
      <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
        {tab === 'invoices' && (
          <>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الرقم', 'Number')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المريض', 'Patient')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'الإجمالي', 'Total')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'المدفوع', 'Paid')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'المتبقي', 'Due')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'الحالة', 'Status')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'إجراء', 'Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-[#5B6877]">
                    {tr(lang, 'لا توجد فواتير مطابقة.', 'No matching invoices.')}
                  </td>
                </tr>
              ) : (
                data.invoices.map((inv) => {
                  const rem = Math.max(0, inv.total - inv.paid_amount);
                  const canWa = rem > 0 && inv.status !== 'cancelled' && !!inv.patient_phone;
                  const waUrl = canWa
                    ? buildWhatsAppUrl(
                        inv.patient_phone || '',
                        buildBalanceReminderText({
                          lang,
                          clinicName: tr(lang, 'عيادة د. ميسم لطب وتجميل الأسنان', 'DR MAYSAM Dental Clinic'),
                          patientName: inv.patient_name || '',
                          invoiceNumber: inv.invoice_number,
                          remainingText: formatMoney(rem, inv.currency),
                        }),
                      )
                    : null;
                  return (
                    <tr key={inv.id} className="border-b border-[#F0F2F5] last:border-b-0 hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4 font-mono font-semibold text-[#174A78]">{inv.invoice_number}</td>
                      <td className="py-3 px-4 font-medium">{inv.patient_name}</td>
                      <td className="py-3 px-4 text-[#5B6877]">{formatShortDate(inv.issue_date, lang)}</td>
                      <td className={`py-3 px-4 font-mono tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(inv.total, inv.currency)}</td>
                      <td className={`py-3 px-4 font-mono tabular-nums text-[#2E9D72] ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(inv.paid_amount, inv.currency)}</td>
                      <td className={`py-3 px-4 font-mono tabular-nums font-semibold ${rem > 0 ? 'text-[#D9534F]' : 'text-[#5B6877]'} ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(rem, inv.currency)}</td>
                      <td className="py-3 px-4 text-center font-medium">
                        {inv.status === 'paid'
                          ? tr(lang, 'مدفوعة', 'Paid')
                          : inv.status === 'partial'
                          ? tr(lang, 'جزئي', 'Partial')
                          : inv.status === 'cancelled'
                          ? tr(lang, 'ملغاة', 'Cancelled')
                          : tr(lang, 'غير مدفوعة', 'Unpaid')}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onPrint({
                                kind: 'invoice',
                                invoice: inv,
                                patientName: inv.patient_name || '',
                                patientCode: inv.patient_code || '',
                                patientPhone: inv.patient_phone || '',
                              })
                            }
                            className="p-1.5 text-[#174A78] hover:bg-[#EAF1F8] rounded cursor-pointer"
                            title={tr(lang, 'طباعة / PDF', 'Print')}
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-[#2E9D72] hover:bg-[#EAF7F2] rounded"
                              title={tr(lang, 'تذكير واتساب بالرصيد المتبقي', 'WhatsApp balance reminder')}
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          )}
                          {rem > 0 && inv.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayForm({
                                  patientId: inv.patient_id,
                                  invoiceId: inv.id,
                                  amount: rem,
                                  currency: inv.currency,
                                  method: 'cash',
                                  paymentDate: new Date().toISOString().slice(0, 10),
                                  notes: `${tr(lang, 'سداد فاتورة', 'Payment for')} ${inv.invoice_number}`,
                                });
                                setPayOpen(true);
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-[#2E9D72] hover:bg-[#EAF7F2] rounded cursor-pointer"
                            >
                              {tr(lang, 'قبض', 'Pay')}
                            </button>
                          )}
                          {inv.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(inv);
                                setCancelReason('');
                                setRefundAmount(inv.paid_amount > 0 ? inv.paid_amount : 0);
                              }}
                              className="p-1.5 text-[#8CA0B5] hover:text-[#D9534F] hover:bg-[#FCECEB] rounded cursor-pointer"
                              title={tr(lang, 'إلغاء / استرداد الفاتورة مع سبب تدقيق', 'Cancel / Refund invoice with audit note')}
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          {(() => {
            const total = data.filteredCounts?.invoices ?? data.counts?.invoices ?? data.invoices.length;
            const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
            const start = total === 0 ? 0 : invPage * PAGE_SIZE + 1;
            const end = Math.min(total, invPage * PAGE_SIZE + data.invoices.length);
            return total > PAGE_SIZE || invPage > 0 ? (
              <div className="px-4 py-2.5 border-t border-[#E1E6EC] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6877] tabular-nums">
                <span>
                  {tr(
                    lang,
                    `عرض ${start.toLocaleString()}–${end.toLocaleString()} من أصل ${total.toLocaleString()} فاتورة`,
                    `Showing ${start.toLocaleString()}–${end.toLocaleString()} of ${total.toLocaleString()} invoices`,
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={invPage === 0}
                    onClick={() => setInvPage((p) => Math.max(0, p - 1))}
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:opacity-40 cursor-pointer"
                  >
                    {lang === 'ar' ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                    <span>{tr(lang, 'السابق', 'Prev')}</span>
                  </button>
                  <span className="px-2 font-mono font-semibold text-[#0F2A5C]">
                    {invPage + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={invPage + 1 >= totalPages}
                    onClick={() => setInvPage((p) => p + 1)}
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:opacity-40 cursor-pointer"
                  >
                    <span>{tr(lang, 'التالي', 'Next')}</span>
                    {lang === 'ar' ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            ) : null;
          })()}
          </>
        )}

        {tab === 'payments' && (
          <>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'رقم السند', 'Receipt No')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المريض', 'Patient')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الطريقة', 'Method')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'المبلغ', 'Amount')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'طباعة', 'Print')}</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-[#5B6877]">
                    {tr(lang, 'لا توجد سندات قبض مطابقة.', 'No matching receipts.')}
                  </td>
                </tr>
              ) : (
                data.payments.map((py) => (
                  <tr key={py.id} className="border-b border-[#F0F2F5] last:border-b-0">
                    <td className="py-3 px-4 font-mono font-semibold text-[#174A78]">{py.receipt_number}</td>
                    <td className="py-3 px-4">{py.patient_name}</td>
                    <td className="py-3 px-4 text-[#5B6877]">{formatShortDate(py.payment_date, lang)}</td>
                    <td className="py-3 px-4">{py.method}</td>
                    <td className={`py-3 px-4 font-mono font-bold text-[#2E9D72] tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                      {formatMoney(py.amount, py.currency)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => onPrint({ kind: 'receipt', payment: py, patientName: py.patient_name || '', patientCode: py.patient_code || '' })}
                        className="p-1.5 text-[#174A78] hover:bg-[#EAF1F8] rounded cursor-pointer"
                      >
                        <Printer className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {(() => {
            const total = data.filteredCounts?.payments ?? data.counts?.payments ?? data.payments.length;
            const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
            const start = total === 0 ? 0 : payPage * PAGE_SIZE + 1;
            const end = Math.min(total, payPage * PAGE_SIZE + data.payments.length);
            return total > PAGE_SIZE || payPage > 0 ? (
              <div className="px-4 py-2.5 border-t border-[#E1E6EC] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6877] tabular-nums">
                <span>
                  {tr(
                    lang,
                    `عرض ${start.toLocaleString()}–${end.toLocaleString()} من أصل ${total.toLocaleString()} سند`,
                    `Showing ${start.toLocaleString()}–${end.toLocaleString()} of ${total.toLocaleString()} receipts`,
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={payPage === 0}
                    onClick={() => setPayPage((p) => Math.max(0, p - 1))}
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:opacity-40 cursor-pointer"
                  >
                    {lang === 'ar' ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                    <span>{tr(lang, 'السابق', 'Prev')}</span>
                  </button>
                  <span className="px-2 font-mono font-semibold text-[#0F2A5C]">
                    {payPage + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={payPage + 1 >= totalPages}
                    onClick={() => setPayPage((p) => p + 1)}
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:opacity-40 cursor-pointer"
                  >
                    <span>{tr(lang, 'التالي', 'Next')}</span>
                    {lang === 'ar' ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            ) : null;
          })()}
          </>
        )}

        {tab === 'expenses' && (
          <>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الرقم', 'No')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الفئة / الوصف', 'Category / Description')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'المبلغ', 'Amount')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'حذف', 'Del')}</th>
              </tr>
            </thead>
            <tbody>
              {data.expenses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-[#5B6877]">
                    {tr(lang, 'لا توجد مصروفات مطابقة.', 'No matching expenses.')}
                  </td>
                </tr>
              ) : (
                data.expenses.map((ex) => (
                  <tr key={ex.id} className="border-b border-[#F0F2F5] last:border-b-0">
                    <td className="py-3 px-4 font-mono">{ex.expense_number}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#29323D]">{ex.description}</div>
                      <div className="text-[11px] text-[#8A97A8]">{ex.category} {ex.supplier_name ? `· ${ex.supplier_name}` : ''}</div>
                    </td>
                    <td className="py-3 px-4 text-[#5B6877]">{formatShortDate(ex.expense_date, lang)}</td>
                    <td className={`py-3 px-4 font-mono font-bold text-[#D9534F] tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                      {formatMoney(ex.amount, ex.currency)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button type="button" onClick={() => handleDeleteExpense(ex.id)} className="text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer">
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {(() => {
            const total = data.filteredCounts?.expenses ?? data.counts?.expenses ?? data.expenses.length;
            const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
            const start = total === 0 ? 0 : expPage * PAGE_SIZE + 1;
            const end = Math.min(total, expPage * PAGE_SIZE + data.expenses.length);
            return total > PAGE_SIZE || expPage > 0 ? (
              <div className="px-4 py-2.5 border-t border-[#E1E6EC] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6877] tabular-nums">
                <span>
                  {tr(
                    lang,
                    `عرض ${start.toLocaleString()}–${end.toLocaleString()} من أصل ${total.toLocaleString()} مصروف`,
                    `Showing ${start.toLocaleString()}–${end.toLocaleString()} of ${total.toLocaleString()} expenses`,
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={expPage === 0}
                    onClick={() => setExpPage((p) => Math.max(0, p - 1))}
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:opacity-40 cursor-pointer"
                  >
                    {lang === 'ar' ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                    <span>{tr(lang, 'السابق', 'Prev')}</span>
                  </button>
                  <span className="px-2 font-mono font-semibold text-[#0F2A5C]">
                    {expPage + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={expPage + 1 >= totalPages}
                    onClick={() => setExpPage((p) => p + 1)}
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:opacity-40 cursor-pointer"
                  >
                    <span>{tr(lang, 'التالي', 'Next')}</span>
                    {lang === 'ar' ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            ) : null;
          })()}
          </>
        )}

        {tab === 'cashbox' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'البيان', 'Description')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المنفذ', 'By')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'القيمة', 'Amount')}</th>
              </tr>
            </thead>
            <tbody>
              {data.cashbox.map((tx) => (
                <tr key={tx.id} className="border-b border-[#F0F2F5] last:border-b-0">
                  <td className="py-3 px-4 font-mono text-[#5B6877]">{tx.tx_date}</td>
                  <td className="py-3 px-4">{tx.description}</td>
                  <td className="py-3 px-4 text-[#5B6877]">{tx.created_by}</td>
                  <td className={`py-3 px-4 font-mono font-bold tabular-nums ${tx.tx_type === 'income' ? 'text-[#2E9D72]' : 'text-[#D9534F]'} ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                    {tx.tx_type === 'income' ? '+' : '-'}{formatMoney(tx.amount, tx.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Invoice Modal */}
      {invOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleCreateInvoice} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-lg bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3.5">
            <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'إصدار فاتورة / تقدير تكلفة', 'New Invoice / Estimate')}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <PatientSearchPicker
                  lang={lang}
                  value={invForm.patientId}
                  initialPatients={patients}
                  onSelect={(pt) => setInvForm({ ...invForm, patientId: pt?.id || '' })}
                  required
                />
              </div>
              <select value={invForm.docType} onChange={(e) => setInvForm({ ...invForm, docType: e.target.value as 'invoice' | 'estimate' })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
                <option value="invoice">{tr(lang, 'فاتورة علاج', 'Invoice')}</option>
                <option value="estimate">{tr(lang, 'تقدير تكلفة', 'Estimate')}</option>
              </select>
              <select value={invForm.currency} onChange={(e) => setInvForm({ ...invForm, currency: e.target.value as CurrencyCode })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="SYP">SYP (ل.س)</option>
              </select>
              <input type="number" min={0} placeholder={tr(lang, 'خصم', 'Discount')} value={invForm.discount} onChange={(e) => setInvForm({ ...invForm, discount: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            </div>
            {visitClass && (
              <div className="p-2.5 rounded-md bg-[#F5F9FD] border border-[#C9DCEF] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-[#0F2A5C] tabular-nums">
                  <strong>{lang === 'ar' ? visitClass.labelAr : visitClass.labelEn}</strong>
                  {' · '}
                  {visitClass.isFirstVisit
                    ? tr(lang, 'أول زيارة للمريض', 'First visit')
                    : tr(
                        lang,
                        `آخر زيارة قبل ${visitClass.daysSinceLastVisit} يوم (الحد: ${visitClass.thresholdDays} يوم)`,
                        `Last visit ${visitClass.daysSinceLastVisit}d ago (threshold: ${visitClass.thresholdDays}d)`,
                      )}
                  {' · '}
                  <span className="font-mono font-bold text-[#174A78]">
                    {formatMoney(visitClass.suggestedPriceUsd * (data.rates?.[invForm.currency] || 1), invForm.currency)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={applyVisitClassToInvoice}
                  className="px-2.5 py-1 rounded bg-[#174A78] hover:bg-[#123A5E] text-white text-[11px] font-medium cursor-pointer whitespace-nowrap"
                >
                  {tr(lang, '+ إدراج كبند في الفاتورة', '+ Add Line Item')}
                </button>
              </div>
            )}
            {invForm.items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <input required placeholder={tr(lang, 'وصف الإجراء', 'Procedure')} value={it.description} onChange={(e) => { const n = [...invForm.items]; n[idx] = { ...n[idx], description: e.target.value }; setInvForm({ ...invForm, items: n }); }} className="col-span-6 h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs" />
                <input type="number" min={1} value={it.qty} onChange={(e) => { const n = [...invForm.items]; n[idx] = { ...n[idx], qty: Number(e.target.value) }; setInvForm({ ...invForm, items: n }); }} className="col-span-2 h-9 px-2 rounded-md border border-[#E1E6EC] text-xs" />
                <input type="number" min={0} value={it.unitPrice} onChange={(e) => { const n = [...invForm.items]; n[idx] = { ...n[idx], unitPrice: Number(e.target.value) }; setInvForm({ ...invForm, items: n }); }} className="col-span-4 h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs" />
              </div>
            ))}
            <button type="button" onClick={() => setInvForm({ ...invForm, items: [...invForm.items, { description: '', qty: 1, unitPrice: 50 }] })} className="text-xs text-[#174A78] hover:underline cursor-pointer">+ {tr(lang, 'إضافة بند', 'Add Line Item')}</button>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInvOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">{tr(lang, 'إلغاء', 'Cancel')}</button>
              <button type="submit" className="px-5 py-2 text-xs bg-[#174A78] text-white rounded-md cursor-pointer">{tr(lang, 'حفظ وإصدار', 'Create')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Modal */}
      {payOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleRecordPayment} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-md bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3.5">
            <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'تسجيل سند قبض', 'Record Payment Receipt')}</h3>
            <PatientSearchPicker
              lang={lang}
              value={payForm.patientId}
              initialPatients={patients}
              onSelect={(pt) => setPayForm({ ...payForm, patientId: pt?.id || '' })}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <input type="number" min={0.01} step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <select value={payForm.currency} onChange={(e) => setPayForm({ ...payForm, currency: e.target.value as CurrencyCode })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="SYP">SYP</option>
              </select>
            </div>
            <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value as 'cash' | 'card' | 'transfer' })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
              <option value="cash">{tr(lang, 'نقدي (Cash)', 'Cash')}</option>
              <option value="card">{tr(lang, 'بطاقة (Card)', 'Card')}</option>
              <option value="transfer">{tr(lang, 'تحويل (Transfer)', 'Transfer')}</option>
            </select>
            <input placeholder={tr(lang, 'ملاحظات', 'Notes')} value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">{tr(lang, 'إلغاء', 'Cancel')}</button>
              <button type="submit" className="px-5 py-2 text-xs bg-[#2E9D72] text-white rounded-md cursor-pointer">{tr(lang, 'حفظ سند القبض', 'Save Receipt')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Expense Modal */}
      {expOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleCreateExpense} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-md bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3.5">
            <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'تسجيل مصروف عيادة', 'Record Expense')}</h3>
            <div>
              <input required placeholder={tr(lang, 'الفئة (مواد طبية، مخبر، تعقيم...)', 'Category')} value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <PresetChips
                options={presets?.expense_categories}
                currentValue={expForm.category}
                onSelect={(v) => setExpForm({ ...expForm, category: v })}
                mode="replace"
                lang={lang}
              />
            </div>
            <input required placeholder={tr(lang, 'وصف المصروف', 'Description')} value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <input type="number" min={0.01} step="0.01" required value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <select value={expForm.currency} onChange={(e) => setExpForm({ ...expForm, currency: e.target.value as CurrencyCode })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="SYP">SYP</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setExpOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">{tr(lang, 'إلغاء', 'Cancel')}</button>
              <button type="submit" className="px-5 py-2 text-xs bg-[#174A78] text-white rounded-md cursor-pointer">{tr(lang, 'حفظ المصروف', 'Save')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel / Refund Invoice Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!cancelReason.trim() || cancelReason.trim().length < 3) {
                onNotify(tr(lang, 'يرجى إدخال سبب الإلغاء (3 أحرف على الأقل).', 'Please enter a reason (min 3 characters).'), 'error');
                return;
              }
              setCancelling(true);
              try {
                await apiFetch(`/api/invoices/${cancelTarget.id}/cancel`, {
                  method: 'POST',
                  body: JSON.stringify({
                    reason: cancelReason.trim(),
                    refundAmount: Math.max(0, Math.min(cancelTarget.paid_amount, Number(refundAmount) || 0)),
                  }),
                });
                onNotify(
                  Number(refundAmount) > 0
                    ? tr(lang, 'تم إلغاء الفاتورة وتسجيل الاسترداد المالي في الصندوق والتدقيق.', 'Invoice cancelled & refund recorded in cashbox and audit log.')
                    : tr(lang, 'تم إلغاء الفاتورة وتوثيق السبب في سجل التدقيق.', 'Invoice cancelled with audit note recorded.'),
                );
                setCancelTarget(null);
                load();
              } catch (err) {
                onNotify((err as Error).message, 'error');
              } finally {
                setCancelling(false);
              }
            }}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            className="w-full max-w-md bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3.5"
          >
            <h3 className="text-base font-bold text-[#B63E3A]">
              {tr(lang, 'إلغاء / استرداد فاتورة', 'Cancel / Refund Invoice')} — {cancelTarget.invoice_number}
            </h3>
            <div className="p-3 rounded-md bg-[#FCECEB] border border-[#F3C5C3] text-xs text-[#9A3431]">
              {tr(
                lang,
                `المريض: ${cancelTarget.patient_name || ''} · الإجمالي: ${formatMoney(cancelTarget.total, cancelTarget.currency)} · المدفوع: ${formatMoney(cancelTarget.paid_amount, cancelTarget.currency)}`,
                `Patient: ${cancelTarget.patient_name || ''} · Total: ${formatMoney(cancelTarget.total, cancelTarget.currency)} · Paid: ${formatMoney(cancelTarget.paid_amount, cancelTarget.currency)}`,
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">
                {tr(lang, 'سبب الإلغاء / ملاحظة التدقيق (إلزامي)', 'Cancellation / Audit Reason (required)')}
              </label>
              <textarea
                required
                minLength={3}
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder={tr(lang, 'مثال: تعديل خطة العلاج / خطأ في الإدخال / طلب المريض...', 'e.g. Treatment plan changed / duplicate entry / patient refund...')}
                className="w-full p-2.5 rounded-md border border-[#E1E6EC] text-xs"
              />
            </div>
            {cancelTarget.paid_amount > 0 && (
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">
                  {tr(lang, `مبلغ الاسترداد من الصندوق (${cancelTarget.currency})`, `Refund Amount (${cancelTarget.currency})`)}
                </label>
                <input
                  type="number"
                  min={0}
                  max={cancelTarget.paid_amount}
                  step="0.01"
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm font-mono"
                />
                <div className="text-[11px] text-[#5B6877] mt-1">
                  {tr(lang, 'اتركه 0 للإلغاء دون صرف نقدي من الصندوق.', 'Leave 0 to cancel without cashbox outflow.')}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="h-9 px-4 text-xs border border-[#E1E6EC] rounded-md cursor-pointer"
              >
                {tr(lang, 'تراجع', 'Back')}
              </button>
              <button
                type="submit"
                disabled={cancelling}
                className="h-9 px-5 text-xs font-semibold bg-[#D9534F] hover:bg-[#C1413D] text-white rounded-md cursor-pointer disabled:opacity-50"
              >
                {tr(lang, 'تأكيد الإلغاء والتوثيق', 'Confirm Cancel')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
