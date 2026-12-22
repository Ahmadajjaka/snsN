import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatMoney, formatShortDate, tr } from '../lib/i18n';
import type { CurrencyCode, Lang, Patient, PlanInstallment, TreatmentPlan } from '../types';
import { PatientSearchPicker } from './PatientSearchPicker';

interface TreatmentPlansViewProps {
  lang: Lang;
  patients: Patient[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function TreatmentPlansView({ lang, patients, onNotify }: TreatmentPlansViewProps) {
  const PAGE_SIZE = 12;
  const [plans, setPlans] = useState<TreatmentPlan[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'draft' | 'cancelled'>('all');
  const [page, setPage] = useState(0);

  const [open, setOpen] = useState(false);
  const [schedulePlan, setSchedulePlan] = useState<TreatmentPlan | null>(null);
  const [schedForm, setSchedForm] = useState({
    count: 3,
    startDate: new Date().toISOString().slice(0, 10),
    intervalDays: 30,
  });

  const [form, setForm] = useState({
    patientId: patients[0]?.id || '',
    title: '',
    diagnosis: '',
    targetTeeth: '',
    currency: 'USD' as CurrencyCode,
    paidAmount: 0,
    sessions: [{ procedureName: '', fdiNumber: '', cost: 80, scheduledDate: '' }],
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
      const res = await apiFetch<{ plans: TreatmentPlan[]; total: number }>(`/api/plans?${qs.toString()}`);
      setPlans(res.plans);
      setTotal(res.total);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  useEffect(() => {
    load();
  }, [debouncedSearch, statusFilter, page]);

  const toggleSession = async (sessionId: string, currentlyDone: boolean) => {
    try {
      await apiFetch(`/api/plans/sessions/${sessionId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: currentlyDone ? 'pending' : 'completed' }),
      });
      load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/plans', {
        method: 'POST',
        body: JSON.stringify({
          patientId: form.patientId,
          title: form.title,
          diagnosis: form.diagnosis,
          targetTeeth: form.targetTeeth,
          currency: form.currency,
          paidAmount: Number(form.paidAmount),
          sessions: form.sessions
            .filter((s) => s.procedureName.trim())
            .map((s) => ({
              procedureName: s.procedureName,
              fdiNumber: s.fdiNumber ? Number(s.fdiNumber) : null,
              cost: Number(s.cost),
              scheduledDate: s.scheduledDate,
            })),
        }),
      });
      setOpen(false);
      load();
      onNotify(tr(lang, 'تم إنشاء الخطة العلاجية بنجاح.', 'Treatment plan created.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleGenerateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulePlan) return;
    try {
      await apiFetch(`/api/plans/${schedulePlan.id}/installments`, {
        method: 'POST',
        body: JSON.stringify({
          count: Number(schedForm.count),
          startDate: schedForm.startDate,
          intervalDays: Number(schedForm.intervalDays),
          replacePending: true,
        }),
      });
      setSchedulePlan(null);
      load();
      onNotify(tr(lang, 'تم إنشاء جدول الأقساط للخطة العلاجية.', 'Installment schedule generated.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handlePayInstallment = async (inst: PlanInstallment) => {
    try {
      const res = await apiFetch<{ receipt_number: string }>(`/api/plans/installments/${inst.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({ method: 'cash' }),
      });
      load();
      onNotify(
        tr(
          lang,
          `تم تحصيل القسط #${inst.installment_order} وإصدار سند قبض (${res.receipt_number}).`,
          `Installment #${inst.installment_order} paid — receipt ${res.receipt_number} issued.`,
        ),
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDeleteInstallment = async (instId: string) => {
    try {
      await apiFetch(`/api/plans/installments/${instId}`, { method: 'DELETE' });
      load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startIdx = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endIdx = Math.min(total, page * PAGE_SIZE + plans.length);

  return (
    <div className="space-y-4">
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
              placeholder={tr(lang, 'ابحث باسم المريض أو عنوان الخطة...', 'Search patient, code, or plan title...')}
              className={`w-full h-10 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs focus:outline-none focus:border-[#174A78] ${
                lang === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="h-10 inline-flex items-center gap-1.5 px-4 text-xs font-medium bg-[#174A78] hover:bg-[#123A5E] text-white rounded-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(lang, 'خطة علاجية جديدة', 'New Treatment Plan')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { k: 'all', ar: 'الكل', en: 'All' },
              { k: 'active', ar: 'نشطة', en: 'Active' },
              { k: 'completed', ar: 'مكتملة', en: 'Completed' },
              { k: 'draft', ar: 'مسودة', en: 'Draft' },
              { k: 'cancelled', ar: 'ملغاة', en: 'Cancelled' },
            ] as const
          ).map((st) => (
            <button
              key={st.k}
              type="button"
              onClick={() => {
                setStatusFilter(st.k);
                setPage(0);
              }}
              className={`h-8 px-3 rounded-md text-xs font-medium border cursor-pointer ${
                statusFilter === st.k
                  ? 'bg-[#174A78] text-white border-[#174A78]'
                  : 'bg-white text-[#5B6877] border-[#E1E6EC] hover:border-[#174A78]'
              }`}
            >
              {st[lang]}
            </button>
          ))}
        </div>
      </div>

      {plans.length === 0 ? (
        <div className="bg-white rounded-lg border border-[#E1E6EC] p-10 text-center text-xs text-[#5B6877]">
          {tr(lang, 'لا توجد خطط علاجية مطابقة.', 'No matching treatment plans.')}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {plans.map((pl) => {
            const done = pl.sessions.filter((s) => s.status === 'completed').length;
            const pct = pl.sessions.length > 0 ? Math.round((done / pl.sessions.length) * 100) : 0;
            const remaining = Math.max(0, pl.total_cost - pl.paid_amount);
            const installments = pl.installments || [];
            return (
              <div key={pl.id} className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[#0F2A5C]">{pl.title}</h3>
                    <div className="text-xs text-[#5B6877] mt-0.5">
                      {pl.patient_name} · {pl.patient_code}
                      {pl.target_teeth ? ` · FDI ${pl.target_teeth}` : ''}
                    </div>
                    {pl.diagnosis && <div className="text-xs text-[#29323D] mt-1">{pl.diagnosis}</div>}
                  </div>
                  <span className="font-mono text-sm font-bold text-[#174A78] tabular-nums">{pct}%</span>
                </div>

                <div className="h-2 bg-[#E9EEF3] rounded-full overflow-hidden">
                  <div className="h-full bg-[#2E9D72] transition-all" style={{ width: `${pct}%` }} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2 bg-[#F8FAFC] rounded-md">
                    <div className="text-[#5B6877]">{tr(lang, 'التكلفة', 'Total')}</div>
                    <div className="font-mono font-bold mt-0.5 tabular-nums">{formatMoney(pl.total_cost, pl.currency)}</div>
                  </div>
                  <div className="p-2 bg-[#F8FAFC] rounded-md">
                    <div className="text-[#5B6877]">{tr(lang, 'المدفوع', 'Paid')}</div>
                    <div className="font-mono font-bold text-[#2E9D72] mt-0.5 tabular-nums">{formatMoney(pl.paid_amount, pl.currency)}</div>
                  </div>
                  <div className="p-2 bg-[#F8FAFC] rounded-md">
                    <div className="text-[#5B6877]">{tr(lang, 'المتبقي', 'Remaining')}</div>
                    <div className="font-mono font-bold text-[#D9534F] mt-0.5 tabular-nums">{formatMoney(remaining, pl.currency)}</div>
                  </div>
                </div>

                <div className="divide-y divide-[#F0F2F5] border-t border-[#E1E6EC]">
                  {pl.sessions.map((s) => {
                    const isDone = s.status === 'completed';
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleSession(s.id, isDone)}
                        className="w-full py-2.5 flex items-center justify-between gap-2 text-start text-xs hover:bg-[#FAFBFD] cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isDone ? (
                            <CheckCircle2 className="w-4 h-4 text-[#2E9D72] shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-[#9AA6B4] shrink-0" />
                          )}
                          <span className={isDone ? 'line-through text-[#8A97A8]' : 'text-[#29323D] font-medium'}>
                            {s.session_order}. {s.procedure_name}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[#5B6877] shrink-0">
                          {formatMoney(s.cost, pl.currency)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Installment Payment Schedule */}
                <div className="border-t border-[#E1E6EC] pt-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2A5C]">
                      <CalendarClock className="w-3.5 h-3.5 text-[#174A78]" />
                      <span>{tr(lang, 'جدول الأقساط', 'Installment Schedule')} ({installments.length})</span>
                    </div>
                    {remaining > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSchedulePlan(pl);
                          setSchedForm({ count: 3, startDate: todayIso, intervalDays: 30 });
                        }}
                        className="text-[11px] font-medium text-[#174A78] hover:underline cursor-pointer"
                      >
                        + {tr(lang, 'جدولة المتبقي أقساطاً', 'Schedule Installments')}
                      </button>
                    )}
                  </div>

                  {installments.length > 0 && (
                    <div className="space-y-1.5">
                      {installments.map((inst) => {
                        const isPaid = inst.status === 'paid';
                        const isOverdue = !isPaid && inst.due_date < todayIso;
                        return (
                          <div
                            key={inst.id}
                            className={`px-2.5 py-2 rounded border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                              isPaid
                                ? 'bg-[#EBF7F2] border-[#C6E8DA]'
                                : isOverdue
                                ? 'bg-[#FCECEB] border-[#F3C5C3]'
                                : 'bg-[#FAFBFD] border-[#E1E6EC]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono font-bold text-[#0F2A5C]">#{inst.installment_order}</span>
                              <span className="font-mono text-[#5B6877] flex items-center gap-1">
                                {isOverdue && <AlertTriangle className="w-3 h-3 text-[#D9534F]" />}
                                {formatShortDate(inst.due_date, lang)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold tabular-nums text-[#29323D]">
                                {formatMoney(inst.amount, pl.currency)}
                              </span>
                              {isPaid ? (
                                <span className="font-semibold text-[#217A58]">{tr(lang, 'مدفوع', 'Paid')}</span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handlePayInstallment(inst)}
                                    className="px-2 py-0.5 rounded bg-[#2E9D72] hover:bg-[#258560] text-white font-medium cursor-pointer"
                                  >
                                    {tr(lang, 'قبض', 'Pay')}
                                  </button>
                                  {inst.status === 'pending' && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteInstallment(inst.id)}
                                      className="text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                                      title={tr(lang, 'حذف القسط', 'Delete')}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(total > PAGE_SIZE || page > 0) && (
        <div className="bg-white rounded-lg border border-[#E1E6EC] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6877] tabular-nums">
          <span>
            {tr(
              lang,
              `عرض ${startIdx.toLocaleString()}–${endIdx.toLocaleString()} من أصل ${total.toLocaleString()} خطة`,
              `Showing ${startIdx.toLocaleString()}–${endIdx.toLocaleString()} of ${total.toLocaleString()} plans`,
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

      {/* New Plan Modal */}
      {open && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleSave} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-lg bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3.5 max-h-[90vh] overflow-auto">
            <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'إنشاء خطة علاجية', 'Create Treatment Plan')}</h3>
            <PatientSearchPicker
              lang={lang}
              value={form.patientId}
              initialPatients={patients}
              onSelect={(pt) => setForm({ ...form, patientId: pt?.id || '' })}
              required
            />
            <input required placeholder={tr(lang, 'عنوان الخطة العلاجية', 'Plan title')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <input placeholder={tr(lang, 'التشخيص', 'Diagnosis')} value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <input placeholder={tr(lang, 'الأسنان المعنية (مثال: 11, 26)', 'Target FDI teeth')} value={form.targetTeeth} onChange={(e) => setForm({ ...form, targetTeeth: e.target.value })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            </div>
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#5B6877]">{tr(lang, 'الجلسات المقترحة', 'Planned Sessions')}</div>
              {form.sessions.map((s, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input
                    required
                    placeholder={tr(lang, 'الإجراء', 'Procedure')}
                    value={s.procedureName}
                    onChange={(e) => {
                      const next = [...form.sessions];
                      next[idx] = { ...next[idx], procedureName: e.target.value };
                      setForm({ ...form, sessions: next });
                    }}
                    className="col-span-6 h-9 px-2.5 rounded-md border border-[#E1E6EC] text-xs"
                  />
                  <input
                    type="number"
                    placeholder="FDI"
                    value={s.fdiNumber}
                    onChange={(e) => {
                      const next = [...form.sessions];
                      next[idx] = { ...next[idx], fdiNumber: e.target.value };
                      setForm({ ...form, sessions: next });
                    }}
                    className="col-span-3 h-9 px-2 rounded-md border border-[#E1E6EC] text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    value={s.cost}
                    onChange={(e) => {
                      const next = [...form.sessions];
                      next[idx] = { ...next[idx], cost: Number(e.target.value) };
                      setForm({ ...form, sessions: next });
                    }}
                    className="col-span-3 h-9 px-2 rounded-md border border-[#E1E6EC] text-xs"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => setForm({ ...form, sessions: [...form.sessions, { procedureName: '', fdiNumber: '', cost: 80, scheduledDate: '' }] })}
                className="text-xs text-[#174A78] hover:underline cursor-pointer"
              >
                + {tr(lang, 'إضافة جلسة', 'Add Session')}
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">{tr(lang, 'إلغاء', 'Cancel')}</button>
              <button type="submit" className="px-5 py-2 text-xs bg-[#174A78] text-white rounded-md cursor-pointer">{tr(lang, 'حفظ الخطة', 'Save Plan')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Generate Installment Schedule Modal */}
      {schedulePlan && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleGenerateSchedule}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            className="w-full max-w-sm bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3.5"
          >
            <h3 className="text-base font-bold text-[#0F2A5C]">
              {tr(lang, 'إنشاء جدول أقساط', 'Generate Installments')}
            </h3>
            <div className="text-xs text-[#5B6877]">
              {schedulePlan.title} ·{' '}
              <strong className="font-mono text-[#D9534F]">
                {formatMoney(Math.max(0, schedulePlan.total_cost - schedulePlan.paid_amount), schedulePlan.currency)}
              </strong>{' '}
              {tr(lang, 'متبقي', 'remaining')}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">
                {tr(lang, 'عدد الأقساط', 'Number of Installments')}
              </label>
              <input
                type="number"
                min={1}
                max={36}
                required
                value={schedForm.count}
                onChange={(e) => setSchedForm({ ...schedForm, count: Number(e.target.value) })}
                className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">
                {tr(lang, 'تاريخ أول قسط', 'First Due Date')}
              </label>
              <input
                type="date"
                required
                value={schedForm.startDate}
                onChange={(e) => setSchedForm({ ...schedForm, startDate: e.target.value })}
                className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6877] mb-1">
                {tr(lang, 'الفاصل الزمني (بالأيام)', 'Interval (Days)')}
              </label>
              <select
                value={schedForm.intervalDays}
                onChange={(e) => setSchedForm({ ...schedForm, intervalDays: Number(e.target.value) })}
                className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm"
              >
                <option value={7}>{tr(lang, 'أسبوعياً (7 أيام)', 'Weekly (7 days)')}</option>
                <option value={15}>{tr(lang, 'كل أسبوعين (15 يوم)', 'Bi-weekly (15 days)')}</option>
                <option value={30}>{tr(lang, 'شهرياً (30 يوم)', 'Monthly (30 days)')}</option>
                <option value={60}>{tr(lang, 'كل شهرين (60 يوم)', 'Every 2 months')}</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSchedulePlan(null)} className="h-9 px-4 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">
                {tr(lang, 'إلغاء', 'Cancel')}
              </button>
              <button type="submit" className="h-9 px-5 text-xs font-semibold bg-[#174A78] text-white rounded-md cursor-pointer">
                {tr(lang, 'توليد الأقساط', 'Generate')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
