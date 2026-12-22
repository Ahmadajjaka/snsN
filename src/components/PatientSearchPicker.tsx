import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Search, UserCheck, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { tr } from '../lib/i18n';
import type { Lang, Patient } from '../types';

interface PatientSearchPickerProps {
  lang: Lang;
  value: string;
  initialPatients?: Patient[];
  selectedPatientHint?: Patient | null;
  onSelect: (patient: Patient | null) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
}

export function PatientSearchPicker({
  lang,
  value,
  initialPatients = [],
  selectedPatientHint = null,
  onSelect,
  placeholder,
  disabled = false,
  required = false,
}: PatientSearchPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Patient[]>(() => initialPatients.slice(0, 20));
  const [loading, setLoading] = useState(false);
  const [resolved, setResolved] = useState<Patient | null>(
    selectedPatientHint || initialPatients.find((p) => p.id === value) || null,
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!value) {
      setResolved(null);
      return;
    }
    if (selectedPatientHint && selectedPatientHint.id === value) {
      setResolved(selectedPatientHint);
      return;
    }
    const found =
      results.find((p) => p.id === value) || initialPatients.find((p) => p.id === value);
    if (found) {
      setResolved(found);
      return;
    }
    let cancelled = false;
    apiFetch<{ patient: Patient }>(`/api/patients/${encodeURIComponent(value)}`)
      .then((res) => {
        if (!cancelled && res.patient) setResolved(res.patient);
      })
      .catch(() => {
        // Ignore if deleted
      });
    return () => {
      cancelled = true;
    };
  }, [value, selectedPatientHint, initialPatients]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const trimmed = query.trim();
    if (!trimmed && initialPatients.length > 0) {
      setResults(initialPatients.slice(0, 20));
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ patients: Patient[] }>(
          `/api/patients?q=${encodeURIComponent(trimmed)}&limit=20`,
        );
        if (active) setResults(res.patients);
      } catch {
        // Keep previous list on transient error
      } finally {
        if (active) setLoading(false);
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query, initialPatients]);

  useEffect(() => {
    const onOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      {required && (
        <input
          tabIndex={-1}
          value={value}
          onChange={() => {}}
          required
          className="sr-only"
          aria-hidden="true"
        />
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setOpen((v) => !v);
          setTimeout(() => inputRef.current?.focus(), 40);
        }}
        className="w-full min-h-[40px] px-3 py-1.5 rounded-md border border-[#E1E6EC] bg-white hover:border-[#174A78] disabled:bg-[#F3F5F7] disabled:opacity-70 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0 text-start">
          {resolved ? (
            <>
              <UserCheck className="w-3.5 h-3.5 text-[#174A78] shrink-0" />
              <div className="min-w-0 truncate">
                <span className="font-semibold text-[#0F2A5C]">{resolved.full_name}</span>
                <span className="font-mono text-[11px] text-[#5B6877] ms-1.5" dir="ltr">
                  {resolved.patient_code}
                </span>
              </div>
            </>
          ) : (
            <span className="text-[#8A97A8]">
              {placeholder || tr(lang, 'اختر أو ابحث عن مريض...', 'Search or select a patient...')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {resolved && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                setResolved(null);
                onSelect(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  setResolved(null);
                  onSelect(null);
                }
              }}
              className="p-0.5 rounded hover:bg-[#F3F5F7] text-[#8A97A8] hover:text-[#D9534F]"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className={`w-4 h-4 text-[#8A97A8] transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {open && (
        <div className="absolute z-40 mt-1 w-full bg-white rounded-md border border-[#CBD4DF] shadow-[0_12px_28px_rgba(15,42,92,0.14)] overflow-hidden">
          <div className="p-2 border-b border-[#E1E6EC] bg-[#FAFBFD] relative">
            <Search
              className={`w-3.5 h-3.5 text-[#8A97A8] absolute top-1/2 -translate-y-1/2 ${
                lang === 'ar' ? 'right-4' : 'left-4'
              }`}
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr(lang, 'ابحث بالاسم أو رقم الملف أو الهاتف...', 'Search name, file code, or phone...')}
              className={`w-full h-9 rounded border border-[#E1E6EC] bg-white text-xs focus:outline-none focus:border-[#174A78] ${
                lang === 'ar' ? 'pr-8 pl-2.5' : 'pl-8 pr-2.5'
              }`}
            />
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-[#F0F2F5]">
            {loading ? (
              <div className="p-3 text-center text-xs text-[#5B6877]">
                {tr(lang, 'جاري البحث...', 'Searching...')}
              </div>
            ) : results.length === 0 ? (
              <div className="p-3 text-center text-xs text-[#5B6877]">
                {tr(lang, 'لا توجد نتائج مطابقة.', 'No matching patients.')}
              </div>
            ) : (
              results.map((p) => {
                const selected = p.id === value;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setResolved(p);
                      onSelect(p);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2.5 text-start text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      selected ? 'bg-[#EBF2F8] text-[#0F2A5C]' : 'hover:bg-[#F5F8FB] text-[#29323D]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{p.full_name}</div>
                      <div className="text-[11px] text-[#5B6877] font-mono" dir="ltr">
                        {p.patient_code} · {p.phone}
                      </div>
                    </div>
                    {p.allergies && p.allergies !== 'لا يوجد' && (
                      <span className="text-[10px] font-semibold text-[#D9534F] shrink-0">
                        {tr(lang, 'حساسية', 'Allergy')}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
