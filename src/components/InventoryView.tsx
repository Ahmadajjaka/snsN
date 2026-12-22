import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { FieldPresetsMap } from '../../shared/presets';
import { apiFetch } from '../lib/api';
import { formatMoney, tr } from '../lib/i18n';
import type { InventoryItem, Lang, Supplier } from '../types';
import PresetChips from './PresetChips';

interface InventoryViewProps {
  lang: Lang;
  presets?: FieldPresetsMap;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function InventoryView({ lang, presets, onNotify }: InventoryViewProps) {
  const [tab, setTab] = useState<'items' | 'suppliers'>('items');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [itemOpen, setItemOpen] = useState(false);
  const [supOpen, setSupOpen] = useState(false);

  const [itemForm, setItemForm] = useState({
    name: '',
    category: 'مواد حشو',
    supplierId: '',
    quantity: 10,
    minThreshold: 5,
    unit: 'علبة',
    unitCostUsd: 15,
    expiryDate: '',
  });
  const [supForm, setSupForm] = useState({ name: '', contactPerson: '', phone: '', address: '' });

  const load = async () => {
    try {
      const res = await apiFetch<{ items: InventoryItem[]; suppliers: Supplier[] }>('/api/inventory');
      setItems(res.items);
      setSuppliers(res.suppliers);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const adjust = async (id: string, delta: number) => {
    try {
      await apiFetch(`/api/inventory/${id}/adjust`, { method: 'POST', body: JSON.stringify({ delta }) });
      load();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          ...itemForm,
          supplierId: itemForm.supplierId || null,
          quantity: Number(itemForm.quantity),
          minThreshold: Number(itemForm.minThreshold),
          unitCostUsd: Number(itemForm.unitCostUsd),
        }),
      });
      setItemOpen(false);
      load();
      onNotify(tr(lang, 'تمت إضافة المادة للمخزون.', 'Inventory item added.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/suppliers', { method: 'POST', body: JSON.stringify(supForm) });
      setSupOpen(false);
      setSupForm({ name: '', contactPerson: '', phone: '', address: '' });
      load();
      onNotify(tr(lang, 'تمت إضافة المورد.', 'Supplier added.'));
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const soonLimit = new Date();
  soonLimit.setDate(soonLimit.getDate() + 30);
  const soonStr = soonLimit.toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-[#E1E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-md">
          <button type="button" onClick={() => setTab('items')} className={`px-3.5 py-1.5 text-xs font-medium rounded cursor-pointer ${tab === 'items' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'}`}>
            {tr(lang, 'المواد والمستلزمات', 'Medical Supplies')}
          </button>
          <button type="button" onClick={() => setTab('suppliers')} className={`px-3.5 py-1.5 text-xs font-medium rounded cursor-pointer ${tab === 'suppliers' ? 'bg-white text-[#174A78] shadow-sm' : 'text-[#5B6877]'}`}>
            {tr(lang, 'الموردون', 'Suppliers')}
          </button>
        </div>

        <button
          type="button"
          onClick={() => (tab === 'items' ? setItemOpen(true) : setSupOpen(true))}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#174A78] text-white rounded-md cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{tab === 'items' ? tr(lang, 'مادة جديدة', 'Add Supply') : tr(lang, 'مورد جديد', 'Add Supplier')}</span>
        </button>
      </div>

      {tab === 'items' ? (
        <div className="bg-white rounded-lg border border-[#E1E6EC] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E1E6EC] text-[#5B6877]">
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الرمز / المادة', 'SKU / Item')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'الفئة / المورد', 'Category / Supplier')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'الكمية', 'Stock')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{tr(lang, 'تكلفة الوحدة', 'Unit Cost')}</th>
                <th className={`py-3 px-4 ${lang === 'ar' ? 'text-right' : 'text-left'}`}>{tr(lang, 'تاريخ الصلاحية', 'Expiry')}</th>
                <th className="py-3 px-4 text-center">{tr(lang, 'الحالة', 'Status')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => {
                const isLow = it.quantity <= it.min_threshold;
                const isExpiring = Boolean(it.expiry_date && it.expiry_date <= soonStr);
                return (
                  <tr key={it.id} className="border-b border-[#F0F2F5] last:border-b-0 hover:bg-[#FAFBFD]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#29323D]">{it.name}</div>
                      <div className="font-mono text-[11px] text-[#8A97A8]">{it.sku}</div>
                    </td>
                    <td className="py-3 px-4 text-[#5B6877]">
                      {it.category}{it.supplier_name ? ` · ${it.supplier_name}` : ''}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-2">
                        <button type="button" onClick={() => adjust(it.id, -1)} className="w-6 h-6 rounded border border-[#E1E6EC] flex items-center justify-center hover:bg-[#F3F5F7] cursor-pointer"><Minus className="w-3 h-3" /></button>
                        <span className="font-mono font-bold tabular-nums min-w-[28px] text-center">{it.quantity}</span>
                        <button type="button" onClick={() => adjust(it.id, 1)} className="w-6 h-6 rounded border border-[#E1E6EC] flex items-center justify-center hover:bg-[#F3F5F7] cursor-pointer"><Plus className="w-3 h-3" /></button>
                      </div>
                    </td>
                    <td className={`py-3 px-4 font-mono tabular-nums ${lang === 'ar' ? 'text-left' : 'text-right'}`}>{formatMoney(it.unit_cost_usd, 'USD')}</td>
                    <td className={`py-3 px-4 font-mono ${isExpiring ? 'text-[#D9534F] font-semibold' : 'text-[#5B6877]'}`}>{it.expiry_date || '—'}</td>
                    <td className="py-3 px-4 text-center font-medium">
                      {isLow ? (
                        <span className="text-[#B57A1A]">{tr(lang, 'منخفض', 'Low')}</span>
                      ) : isExpiring ? (
                        <span className="text-[#D9534F]">{tr(lang, 'قريب الانتهاء', 'Expiring')}</span>
                      ) : (
                        <span className="text-[#2E9D72]">{tr(lang, 'متوفر', 'OK')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suppliers.map((s) => (
            <div key={s.id} className="bg-white rounded-lg border border-[#E1E6EC] p-5 space-y-1.5 text-xs">
              <div className="text-sm font-bold text-[#0F2A5C]">{s.name}</div>
              <div className="text-[#5B6877]">{s.contact_person}</div>
              <div className="font-mono text-[#174A78]" dir="ltr">{s.phone}</div>
              <div className="text-[#5B6877]">{s.address}</div>
            </div>
          ))}
        </div>
      )}

      {itemOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleAddItem} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-md bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3">
            <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'إضافة مستلزم طبي', 'Add Medical Supply')}</h3>
            <input required placeholder={tr(lang, 'اسم المادة', 'Item name')} value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <input required placeholder={tr(lang, 'الفئة', 'Category')} value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
                <PresetChips
                  options={presets?.inventory_categories}
                  currentValue={itemForm.category}
                  onSelect={(v) => setItemForm({ ...itemForm, category: v })}
                  mode="replace"
                  lang={lang}
                />
              </div>
              <select value={itemForm.supplierId} onChange={(e) => setItemForm({ ...itemForm, supplierId: e.target.value })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm">
                <option value="">{tr(lang, '— المورد —', '— Supplier —')}</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input type="number" min={0} placeholder={tr(lang, 'الكمية', 'Qty')} value={itemForm.quantity} onChange={(e) => setItemForm({ ...itemForm, quantity: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <input type="number" min={0} placeholder={tr(lang, 'الحد الأدنى', 'Min')} value={itemForm.minThreshold} onChange={(e) => setItemForm({ ...itemForm, minThreshold: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <input type="number" min={0} step="0.01" placeholder="USD" value={itemForm.unitCostUsd} onChange={(e) => setItemForm({ ...itemForm, unitCostUsd: Number(e.target.value) })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
              <input type="date" value={itemForm.expiryDate} onChange={(e) => setItemForm({ ...itemForm, expiryDate: e.target.value })} className="h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setItemOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">{tr(lang, 'إلغاء', 'Cancel')}</button>
              <button type="submit" className="px-5 py-2 text-xs bg-[#174A78] text-white rounded-md cursor-pointer">{tr(lang, 'إضافة', 'Save')}</button>
            </div>
          </form>
        </div>
      )}

      {supOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F2A5C]/45 flex items-center justify-center p-4">
          <form onSubmit={handleAddSupplier} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="w-full max-w-md bg-white rounded-lg border border-[#E1E6EC] p-6 space-y-3">
            <h3 className="text-base font-bold text-[#0F2A5C]">{tr(lang, 'إضافة مورد', 'Add Supplier')}</h3>
            <input required placeholder={tr(lang, 'اسم الشركة / المورد', 'Supplier name')} value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <input placeholder={tr(lang, 'اسم المسؤول', 'Contact person')} value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <input placeholder={tr(lang, 'الهاتف', 'Phone')} value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" dir="ltr" />
            <input placeholder={tr(lang, 'العنوان', 'Address')} value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className="w-full h-10 px-3 rounded-md border border-[#E1E6EC] text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSupOpen(false)} className="px-4 py-2 text-xs border border-[#E1E6EC] rounded-md cursor-pointer">{tr(lang, 'إلغاء', 'Cancel')}</button>
              <button type="submit" className="px-5 py-2 text-xs bg-[#174A78] text-white rounded-md cursor-pointer">{tr(lang, 'حفظ', 'Save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
