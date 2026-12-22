import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatMoney, formatShortDate, tr } from '../lib/i18n';
import type { CatalogItem, CurrencyCode, Lang, Patient, Treatment } from '../types';
import { PatientSearchPicker } from './PatientSearchPicker';

interface TreatmentsViewProps {
  lang: Lang;
  patients: Patient[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function TreatmentsView({ lang, patients, onNotify }: TreatmentsViewProps) {
  const PAGE_SIZE = 50;
  const [subTab, setSubTab] = useState<'log' | 'catalog'>('catalog');
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [totalTreatments, setTotalTreatments] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [form, setForm] = useState({
    patientId: patients[0]?.id || '',
    catalogId: '',
    procedureName: '',
    category: 'Filling',
    fdiNumber: '',
    price: 80,
    currency: 'USD' as CurrencyCode,
    durationMin: 45,
    treatmentDate: new Date().toISOString().slice(0, 10),
    status: 'completed' as Treatment['status'],
    notes: '',
    createInvoice: true,
  });
  const [catForm, setCatForm] = useState({
    category: 'Cosmetic',
    nameAr: '',
    nameEn: '',
    defaultPriceUsd: 100,
    durationMin: 45,
    description: '',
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
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      const [c, t] = await Promise.all([
        apiFetch<{ catalog: CatalogItem[] }>('/api/treatments/catalog'),
        apiFetch<{ treatments: Treatment[]; total: number }>(`/api/treatments?${qs.toString()}`),
      ]);
      setCatalog(c.catalog);
      setTreatments(t.treatments);
      setTotalTreatments(t.total ?? t.treatments.length);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  useEffect(() => {
    load();
  }, [debouncedSearch, page]);

  const pickCatalog = (id: string) => {
    const item = catalog.find((c) => c.id === id);
    if (!item) return;
    setForm((f) => ({
      ...f,
      catalogId: id,
      procedureName: lang === 'ar' ? item.name_ar : item.name_en,
      category: item.category,
      price: item.default_price_usd,
      durationMin: item.duration_min,
    }));
  };

  const handleSaveTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/treatments', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          fdiNumber: form.fdiNumber ? Number(form.fdiNumber) : null,
          price: Number(form.price),
          durationMin: Number(form.durationMin),
        }),
      });
      setModalOpen(false);
      load();
      onNotify(
        form.createInvoice
          ? tr(lang, 'تم تسجيل العلاج وإنشاء فاتورة للمريض.', 'Treatment recorded & invoice created.')
          : tr(lang, 'تم تسجيل العلاج بنجاح.', 'Treatment recorded.'),
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleSaveCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/treatments/catalog', {
        method: 'POST',
        body: JSON.stringify({
          ...catForm,
          defaultPriceUsd: Number(catForm.defaultPriceUsd),
          durationMin: Number(catForm.durationMin),
        }),
      });
      setCatModalOpen(false);
      setCatForm({ category: 'Cosmetic', nameAr: '', nameEn: '', defaultPriceUsd: 100, durationMin: 45, description: '' });
      load();
      onNotify(tr(lang, 'تم إضافة الإجراء إلى الدليل.', 'Procedure added to catalog.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/treatments/${id}`, { method: 'DELETE' });
      load();
      onNotify(tr(lang, 'تم حذف العلاج.', 'Treatment removed.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDeleteCatalog = async (id: string) => {
    try {
      await apiFetch(`/api/treatments/catalog/${id}`, { method: 'DELETE' });
      load();
      onNotify(tr(lang, 'تم حذف الخدمة من الدليل.', 'Service removed from catalog.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded cursor-pointer ${subTab === 'catalog' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'}`}
          >
            {tr(lang, 'دليل الإجراءات والأسعار', 'Procedures Catalog')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('log')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded cursor-pointer ${subTab === 'log' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'}`}
          >
            {tr(lang, 'سجل العلاجات المنفذة', 'Patient Treatments')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="px-3.5 py-2 text-xs font-medium text-[#174A78] bg-[#EAF1F8] rounded-md cursor-pointer"
          >
            + {tr(lang, 'إجراء جديد للدليل', 'Add Catalog Item')}
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(lang, 'تسجيل علاج لمريض', 'Record Treatment')}</span>
          </button>
        </div>
      </div>

      {subTab === 'catalog' ? (
        <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-xs text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'العلاج / الإجراء', 'Procedure')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الفئة', 'Category')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'المدة', 'Duration')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'السعر الافتراضي', 'Default Price')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'حذف', 'Del')}</th>
              </tr>
            </thead>
            <tbody>
              {catalog.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#5B6877]">
                    {tr(lang, 'لا توجد خدمات مضافة بعد. اضغط "إجراء جديد للدليل" لإضافة خدمات العيادة.', 'No services in catalog yet.')}
                  </td>
                </tr>
              ) : (
                catalog.map((c) => (
                  <tr key={c.id} className="border-b border-[#F0F2F5] last:border-b-0 hover:bg-[#FAFBFD]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#29323D]">{lang === 'ar' ? c.name_ar : c.name_en}</div>
                      <div className="text-xs text-[#8A97A8]">{c.description}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5B6877]">{c.category}</td>
                    <td className="py-3 px-4 text-center font-mono text-xs text-[#5B6877]">{c.duration_min} min</td>
                    <td className={`py-3 px-4 font-mono font-bold text-[#174A78] tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                      {formatMoney(c.default_price_usd, 'USD')}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleDeleteCatalog(c.id)}
                        className="text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer"
                        title={tr(lang, 'حذف الخدمة', 'Delete service')}
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
          <div className="p-3.5 border-b border-[#E1E6EC] flex flex-wrap items-center justify-between gap-2">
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
                placeholder={tr(lang, 'بحث باسم المريض أو الإجراء أو الفئة...', 'Search patient, procedure, or category...')}
                className={`w-full h-9 rounded-md border border-[#E1E6EC] bg-[#FAFBFD] text-xs ${
                  lang === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                }`}
              />
            </div>
            <span className="text-xs text-[#5B6877] tabular-nums">
              {totalTreatments.toLocaleString()} {tr(lang, 'علاج', 'records')}
            </span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-xs text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'المريض', 'Patient')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الإجراء', 'Procedure')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'السن', 'FDI')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'التاريخ', 'Date')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'السعر', 'Price')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'حذف', 'Del')}</th>
              </tr>
            </thead>
            <tbody>
              {treatments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#5B6877]">
                    {tr(lang, 'لا توجد علاجات مسجلة بعد.', 'No treatments recorded yet.')}
                  </td>
                </tr>
              ) : (
                treatments.map((t) => (
                  <tr key={t.id} className="border-b border-[#F0F2F5] last:border-b-0">
                    <td className="py-3 px-4 font-medium text-[#174A78]">{t.patient_name}</td>
                    <td className="py-3 px-4">{t.procedure_name}</td>
                    <td className="py-3 px-4 text-center font-mono text-xs">{t.fdi_number || '—'}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#5B6877]">{formatShortDate(t.treatment_date, lang)}</td>
                    <td className={`py-3 px-4 font-mono font-semibold tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>
                      {formatMoney(t.price, t.currency)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button type="button" onClick={() => handleDelete(t.id)} className="text-[#8CA0B5] hover:text-[#D9534F] cursor-pointer">
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {(totalTreatments > PAGE_SIZE || page > 0) && (
            <div className="px-4 py-2.5 border-t border-[#E1E6EC] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6877] tabular-nums">
              <span>
                {tr(
                  lang,
                  `عرض ${(totalTreatments === 0 ? 0 : page * PAGE_SIZE + 1).toLocaleString()}–${Math.min(totalTreatments, page * PAGE_SIZE + treatments.length).toLocaleString()} من أصل ${totalTreatments.toLocaleString()} علاج`,
                  `Showing ${(totalTreatments === 0 ? 0 : page * PAGE_SIZE + 1).toLocaleString()}–${Math.min(totalTreatments, page * PAGE_SIZE + treatments.length).toLocaleString()} of ${totalTreatments.toLocaleString()} treatments`,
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
                  {page + 1} / {Math.max(1, Math.ceil(totalTreatments / PAGE_SIZE))}
                </span>
                <button
                  type="button"
                  disabled={page + 1 >= Math.max(1, Math.ceil(totalTreatments / PAGE_SIZE))}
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
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleSaveTreatment} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-md bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3.5">
            <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'تسجيل علاج لمريض', 'Record Patient Treatment')}</h3>
            <PatientSearchPicker
              lang={lang}
              value={form.patientId}
              initialPatients={patients}
              onSelect={(pt) => setForm({ ...form, patientId: pt?.id || '' })}
              required
            />
            <select value={form.catalogId} onChange={(e) => pickCatalog(e.target.value)} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
              <option value="">{tr(lang, '— اختر من الدليل —', '— Pick from catalog —')}</option>
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>{lang === 'ar' ? c.name_ar : c.name_en} (${c.default_price_usd})</option>
              ))}
            </select>
            <input required placeholder={tr(lang, 'اسم الإجراء', 'Procedure name')} value={form.procedureName} onChange={(e) => setForm({ ...form, procedureName: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <div className="grid grid-cols-3 gap-2">
              <input type="number" placeholder="FDI" value={form.fdiNumber} onChange={(e) => setForm({ ...form, fdiNumber: e.target.value })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <input type="number" min={0} step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })} className="h-10 px-2 rounded-md border border-[#E1E6EC] text-sm">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="SYP">SYP</option>
              </select>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#29323D] cursor-pointer">
              <input type="checkbox" checked={form.createInvoice} onChange={(e) => setForm({ ...form, createInvoice: e.target.checked })} />
              <span>{tr(lang, 'إنشاء فاتورة تلقائياً في المالية', 'Automatically create invoice in Finance')}</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">{tr(lang, 'إلغاء', 'Cancel')}</button>
              <button type="submit" className="px-5 py-2 text-xs bg-[#174A78] text-white rounded-md cursor-pointer">{tr(lang, 'حفظ العلاج', 'Save')}</button>
            </div>
          </form>
        </div>
      )}

      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCatalog} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-md bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3">
            <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'إضافة إجراء إلى دليل الأسعار', 'Add Procedure to Catalog')}</h3>
            <input required placeholder={tr(lang, 'الاسم بالعربية', 'Arabic name')} value={catForm.nameAr} onChange={(e) => setCatForm({ ...catForm, nameAr: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <input required placeholder={tr(lang, 'الاسم بالإنجليزية', 'English name')} value={catForm.nameEn} onChange={(e) => setCatForm({ ...catForm, nameEn: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <input type="number" min={0} required placeholder="USD" value={catForm.defaultPriceUsd} onChange={(e) => setCatForm({ ...catForm, defaultPriceUsd: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <input type="number" min={5} required placeholder="min" value={catForm.durationMin} onChange={(e) => setCatForm({ ...catForm, durationMin: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCatModalOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">{tr(lang, 'إلغاء', 'Cancel')}</button>
              <button type="submit" className="px-5 py-2 text-xs bg-[#174A78] text-white rounded-md cursor-pointer">{tr(lang, 'إضافة', 'Add')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
