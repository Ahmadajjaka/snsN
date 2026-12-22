import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Link2,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatMoney, formatShortDate, LAB_STATUS_META, tr } from '../lib/i18n';
import { buildLabReadyText, buildWhatsAppUrl } from '../lib/whatsapp';
import type { CurrencyCode, LabOrder, LabOrderStatus, Lang, Patient } from '../types';
import { PatientSearchPicker } from './PatientSearchPicker';

const LAB_STATUSES: LabOrderStatus[] = [
  'ordered',
  'sent',
  'in_lab',
  'received',
  'try_in',
  'fitted',
  'remake',
  'cancelled',
];

const WORK_TYPES = [
  { ar: 'تاج زيركون', en: 'Zirconia Crown' },
  { ar: 'عدسة فينير إيماكس', en: 'E-Max Veneer' },
  { ar: 'جسر خزفي', en: 'Ceramic Bridge' },
  { ar: 'تاج على زرعة', en: 'Implant Crown' },
  { ar: 'طقم أسنان كامل', en: 'Full Denture' },
  { ar: 'واقي ليلي', en: 'Night Guard' },
  { ar: 'تقويم شفاف', en: 'Clear Aligner' },
];

const VITA_SHADES = ['BL1', 'BL2', 'BL3', 'A1', 'A2', 'A3', 'A3.5', 'B1', 'B2', 'C1', 'D2'];

interface LabOrdersViewProps {
  lang: Lang;
  patients: Patient[];
  onOpenPatient: (id: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function LabOrdersView({ lang, patients, onOpenPatient, onNotify }: LabOrdersViewProps) {
  const PAGE_SIZE = 50;
  const [orders, setOrders] = useState<LabOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ total: 0, active: 0, overdue: 0, ready: 0 });
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LabOrder | null>(null);
  const [saving, setSaving] = useState(false);

  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultDueIso = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    patientId: patients[0]?.id || '',
    labName: '',
    workType: lang === 'ar' ? 'تاج زيركون' : 'Zirconia Crown',
    toothFdi: '',
    shade: 'A2',
    sentDate: todayIso,
    dueDate: defaultDueIso,
    status: 'sent' as LabOrderStatus,
    cost: 0,
    currency: 'USD' as CurrencyCode,
    notes: '',
    recordExpense: true,
  });

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(0);
    }, 220);
    return () => window.clearTimeout(t);
  }, [search]);

  const load = async () => {
    try {
      const qs = new URLSearchParams({
        q: debouncedSearch,
        status: statusFilter,
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      const res = await apiFetch<{
        orders: LabOrder[];
        total: number;
        counts: { total: number; active: number; overdue: number; ready: number };
      }>(`/api/lab-orders?${qs.toString()}`);
      setOrders(res.orders);
      setTotal(res.total);
      setCounts(res.counts);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  useEffect(() => {
    load();
  }, [debouncedSearch, statusFilter, page]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      patientId: patients[0]?.id || '',
      labName: '',
      workType: lang === 'ar' ? 'تاج زيركون' : 'Zirconia Crown',
      toothFdi: '',
      shade: 'A2',
      sentDate: todayIso,
      dueDate: defaultDueIso,
      status: 'sent',
      cost: 0,
      currency: 'USD',
      notes: '',
      recordExpense: true,
    });
    setModalOpen(true);
  };

  const openEdit = (lo: LabOrder) => {
    setEditing(lo);
    setForm({
      patientId: lo.patient_id,
      labName: lo.lab_name,
      workType: lo.work_type,
      toothFdi: lo.tooth_fdi,
      shade: lo.shade,
      sentDate: lo.sent_date,
      dueDate: lo.due_date,
      status: lo.status,
      cost: lo.cost,
      currency: lo.currency,
      notes: lo.notes,
      recordExpense: false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.patientId) {
      onNotify(tr(lang, 'يرجى اختيار المريض أولاً.', 'Please select a patient first.'), 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/lab-orders/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            labName: form.labName,
            workType: form.workType,
            toothFdi: form.toothFdi,
            shade: form.shade,
            dueDate: form.dueDate,
            status: form.status,
            cost: Number(form.cost) || 0,
            currency: form.currency,
            notes: form.notes,
          }),
        });
        onNotify(tr(lang, 'تم تحديث طلب المخبر.', 'Lab order updated.'));
      } else {
        await apiFetch('/api/lab-orders', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            cost: Number(form.cost) || 0,
            recordExpense: form.recordExpense && Number(form.cost) > 0,
          }),
        });
        onNotify(
          form.recordExpense && Number(form.cost) > 0
            ? tr(lang, 'تم تسجيل طلب المخبر وإدراج تكلفته في مصروفات المالية.', 'Lab order created & linked to Finance expenses.')
            : tr(lang, 'تم تسجيل طلب المخبر بنجاح.', 'Lab order created.'),
        );
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (id: string, status: LabOrderStatus) => {
    try {
      await apiFetch(`/api/lab-orders/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const linkExpense = async (lo: LabOrder) => {
    try {
      await apiFetch(`/api/lab-orders/${lo.id}/link-expense`, { method: 'POST' });
      onNotify(tr(lang, 'تم ربط تكلفة الطلب بمصروفات المالية.', 'Lab fee recorded as Finance expense.'));
      load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const remove = async (id: string) => {
    try {
      await apiFetch(`/api/lab-orders/${id}`, { method: 'DELETE' });
      onNotify(tr(lang, 'تم حذف طلب المخبر.', 'Lab order removed.'));
      load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startIdx = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endIdx = Math.min(total, page * PAGE_SIZE + orders.length);

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'حالات قيد المتابعة', 'Active Cases')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#174A78] tabular-nums">{counts.active}</div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'متأخرة عن الموعد', 'Overdue Cases')}</div>
          <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${counts.overdue > 0 ? 'text-[#D9534F]' : 'text-[#5B6877]'}`}>
            {counts.overdue}
          </div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'جاهزة للتركيب', 'Ready for Fitting')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#8E6F36] tabular-nums">{counts.ready}</div>
        </div>
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-4">
          <div className="text-xs text-[#5B6877]">{tr(lang, 'إجمالي الطلبات', 'Total Lab Orders')}</div>
          <div className="mt-1 text-2xl font-bold font-mono text-[#0F2A5C] tabular-nums">{counts.total}</div>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
              placeholder={tr(lang, 'بحث بالمريض أو المخبر أو نوع العمل...', 'Search patient, lab, or work type...')}
              className={`w-full h-10 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs focus:outline-none focus:border-[#174A78] ${
                lang === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="h-10 inline-flex items-center gap-1.5 px-4 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(lang, 'طلب مخبر جديد', 'New Lab Order')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all');
              setPage(0);
            }}
            className={`h-8 px-3 rounded-md text-xs font-medium border cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-[#174A78] text-white border-[#174A78]'
                : 'bg-white text-[#5B6877] border-[#E1E6EC] hover:border-[#174A78]'
            }`}
          >
            {tr(lang, 'الكل', 'All')}
          </button>
          {LAB_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(0);
              }}
              className={`h-8 px-3 rounded-md text-xs font-medium border cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#174A78] text-white border-[#174A78]'
                  : 'bg-white text-[#5B6877] border-[#E1E6EC] hover:border-[#174A78]'
              }`}
            >
              {LAB_STATUS_META[st][lang]}
            </button>
          ))}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
              <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الطلب / المريض', 'Order / Patient')}</th>
              <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المخبر / العمل', 'Lab / Work')}</th>
              <th className="py-3 px-4 text-center">{tr(lang, 'السن / اللون', 'Tooth / Shade')}</th>
              <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التسليم المتوقع', 'Due Date')}</th>
              <th className="py-3 px-4 text-center">{tr(lang, 'الحالة', 'Status')}</th>
              <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'التكلفة', 'Lab Fee')}</th>
              <th className="py-3 px-4 text-center">{tr(lang, 'إجراءات', 'Actions')}</th>
            </tr>
          </thead>
          <tbody>
            {orders.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-xs text-[#5B6877]">
                  <FlaskConical className="w-7 h-7 mx-auto mb-2 text-[#CBD4DF]" />
                  {tr(lang, 'لا توجد طلبات مخبر مسجلة حالياً.', 'No dental lab orders recorded yet.')}
                </td>
              </tr>
            ) : (
              orders.map((lo) => {
                const isOverdue =
                  !['fitted', 'cancelled'].includes(lo.status) && !!lo.due_date && lo.due_date < todayIso;
                const meta = LAB_STATUS_META[lo.status];
                const waUrl =
                  ['received', 'try_in'].includes(lo.status) && lo.patient_phone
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
                  <tr key={lo.id} className="border-b border-[#F0F2F5] last:border-b-0 hover:bg-[#FAFBFD]">
                    <td className="py-3 px-4">
                      <div className="font-mono text-[11px] font-semibold text-[#174A78]">{lo.lab_order_number}</div>
                      <button
                        type="button"
                        onClick={() => onOpenPatient(lo.patient_id)}
                        className="font-semibold text-[#29323D] hover:text-[#174A78] hover:underline cursor-pointer text-start"
                      >
                        {lo.patient_name}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#29323D]">{lo.work_type}</div>
                      <div className="text-[11px] text-[#5B6877]">{lo.lab_name}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="font-mono font-semibold text-[#0F2A5C]" dir="ltr">
                        {lo.tooth_fdi ? `FDI ${lo.tooth_fdi}` : '—'}
                      </div>
                      {lo.shade && (
                        <div className="text-[11px] font-mono text-[#8E6F36]">{tr(lang, 'لون', 'Shade')}: {lo.shade}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className={`font-mono tabular-nums flex items-center gap-1 ${isOverdue ? 'text-[#D9534F] font-bold' : 'text-[#29323D]'}`}>
                        {isOverdue && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                        <span>{lo.due_date ? formatShortDate(lo.due_date, lang) : '—'}</span>
                      </div>
                      <div className="text-[10px] text-[#8A97A8]">
                        {tr(lang, 'أُرسل:', 'Sent:')} {formatShortDate(lo.sent_date, lang)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <select
                        value={lo.status}
                        onChange={(e) => quickStatus(lo.id, e.target.value as LabOrderStatus)}
                        className={`h-8 px-2 rounded border border-[#E1E6EC] text-[11px] font-medium ${meta.bg} ${meta.color}`}
                      >
                        {LAB_STATUSES.map((s) => (
                          <option key={s} value={s}>{LAB_STATUS_META[s][lang]}</option>
                        ))}
                      </select>
                    </td>
                    <td className={`py-3 px-4 tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                      <div className="font-mono font-semibold text-[#29323D]">
                        {formatMoney(lo.cost, lo.currency)}
                      </div>
                      {lo.expense_id ? (
                        <div className="text-[10px] text-[#227A58] font-medium">
                          {tr(lang, 'مرتبط بالمصروفات', 'In Expenses')}
                        </div>
                      ) : lo.cost > 0 ? (
                        <button
                          type="button"
                          onClick={() => linkExpense(lo)}
                          className="inline-flex items-center gap-1 text-[10px] text-[#174A78] hover:underline cursor-pointer"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>{tr(lang, 'تسجيل كمصروف', 'Add Expense')}</span>
                        </button>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-[#227A58] hover:bg-[#EAF7F2] rounded"
                            title={tr(lang, 'إبلاغ المريض عبر واتساب بأن التركيبة جاهزة', 'WhatsApp ready notification')}
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(lo)}
                          className="px-2 py-1 text-[11px] text-[#174A78] hover:bg-[#EAF1F8] rounded cursor-pointer"
                        >
                          {tr(lang, 'تعديل', 'Edit')}
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(lo.id)}
                          className="p-1.5 text-[#8CA0B5] hover:text-[#D9534F] rounded cursor-pointer"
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

        {(total > PAGE_SIZE || page > 0) && (
          <div className="px-4 py-2.5 border-t border-[#E1E6EC] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6877] tabular-nums">
            <span>
              {tr(
                lang,
                `عرض ${startIdx.toLocaleString()}–${endIdx.toLocaleString()} من أصل ${total.toLocaleString()} طلب`,
                `Showing ${startIdx.toLocaleString()}–${endIdx.toLocaleString()} of ${total.toLocaleString()} orders`,
              )}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:opacity-40 cursor-pointer"
              >
                {lang === 'ar' ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                <span>{tr(lang, 'السابق', 'Prev')}</span>
              </button>
              <span className="px-2 font-mono font-semibold text-[#0F2A5C]">
                {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 px-2.5 inline-flex items-center gap-1 rounded border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:opacity-40 cursor-pointer"
              >
                <span>{tr(lang, 'التالي', 'Next')}</span>
                {lang === 'ar' ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            className="w-full max-w-xl bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3.5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-[#E1E6EC]">
              <h3 className="text-base font-bold text-[#0F2A5C]">
                {editing ? tr(lang, 'تعديل طلب المخبر', 'Edit Lab Order') : tr(lang, 'إضافة طلب مخبر أسنان', 'New Dental Lab Order')}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-[#5B6877] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editing && (
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'المريض', 'Patient')}</label>
                <PatientSearchPicker
                  lang={lang}
                  value={form.patientId}
                  initialPatients={patients}
                  onSelect={(pt) => setForm({ ...form, patientId: pt?.id || '' })}
                  required
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'اسم المخبر', 'Dental Lab Name')}</label>
                <input
                  required
                  value={form.labName}
                  onChange={(e) => setForm({ ...form, labName: e.target.value })}
                  placeholder={tr(lang, 'مثال: مخبر الابتسامة الذهبية', 'e.g. Digital Smile Lab')}
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'نوع العمل المخبري', 'Work Type')}</label>
                <input
                  required
                  value={form.workType}
                  onChange={(e) => setForm({ ...form, workType: e.target.value })}
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WORK_TYPES.map((wt) => (
                <button
                  key={wt.en}
                  type="button"
                  onClick={() => setForm({ ...form, workType: wt[lang] })}
                  className="px-2.5 py-1 rounded border border-[#E1E6EC] bg-[#FAFBFD] hover:border-[#174A78] text-[11px] text-[#29323D] cursor-pointer"
                >
                  {wt[lang]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'السن (FDI)', 'Tooth (FDI)')}</label>
                <input
                  value={form.toothFdi}
                  onChange={(e) => setForm({ ...form, toothFdi: e.target.value })}
                  placeholder="11, 21"
                  dir="ltr"
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'درجة اللون (Shade)', 'Shade')}</label>
                <input
                  value={form.shade}
                  onChange={(e) => setForm({ ...form, shade: e.target.value })}
                  placeholder="A2"
                  dir="ltr"
                  className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-xs font-mono"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'الحالة', 'Status')}</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as LabOrderStatus })}
                  className="w-full h-10 px-2.5 rounded-md border border-[#E1E6EC] text-xs"
                >
                  {LAB_STATUSES.map((s) => (
                    <option key={s} value={s}>{LAB_STATUS_META[s][lang]}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-1" dir="ltr">
              {VITA_SHADES.map((sh) => (
                <button
                  key={sh}
                  type="button"
                  onClick={() => setForm({ ...form, shade: sh })}
                  className={`px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
                    form.shade === sh
                      ? 'bg-[#C7A76C] text-white border-[#C7A76C] font-bold'
                      : 'bg-white text-[#5B6877] border-[#E1E6EC] hover:border-[#C7A76C]'
                  }`}
                >
                  {sh}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'تاريخ الإرسال', 'Sent Date')}</label>
                <input
                  type="date"
                  value={form.sentDate}
                  disabled={Boolean(editing)}
                  onChange={(e) => setForm({ ...form, sentDate: e.target.value })}
                  className="w-full h-10 px-2 rounded-md border border-[#E1E6EC] text-xs font-mono disabled:bg-[#F3F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'موعد التسليم', 'Due Date')}</label>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="w-full h-10 px-2 rounded-md border border-[#E1E6EC] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'تكلفة المخبر', 'Lab Fee')}</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })}
                  className="w-full h-10 px-2.5 rounded-md border border-[#E1E6EC] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'العملة', 'Currency')}</label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
                  className="w-full h-10 px-2 rounded-md border border-[#E1E6EC] text-xs"
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="SYP">SYP</option>
                </select>
              </div>
            </div>

            {!editing && (
              <label className="inline-flex items-center gap-2 text-xs text-[#0F2A5C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.recordExpense}
                  onChange={(e) => setForm({ ...form, recordExpense: e.target.checked })}
                />
                <span>
                  {tr(lang, 'إدراج تكلفة المخبر تلقائياً كمصروف في المالية والصندوق', 'Record lab fee directly in Finance expenses')}
                </span>
              </label>
            )}

            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">{tr(lang, 'ملاحظات للمخبر', 'Lab Instructions / Notes')}</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full p-2.5 rounded-md border border-[#E1E6EC] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E1E6EC]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-10 px-4 text-xs border border-[#E1E6EC] rounded-md cursor-pointer"
              >
                {tr(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer disabled:opacity-50"
              >
                {editing ? tr(lang, 'حفظ التعديلات', 'Save Changes') : tr(lang, 'إنشاء الطلب', 'Create Order')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
