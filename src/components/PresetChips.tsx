import type { Lang } from '../types';

interface PresetChipsProps {
  options?: string[];
  currentValue: string;
  onSelect: (nextValue: string) => void;
  mode?: 'replace' | 'append';
  lang?: Lang;
  className?: string;
}

export default function PresetChips({
  options,
  currentValue,
  onSelect,
  mode = 'replace',
  lang = 'ar',
  className = '',
}: PresetChipsProps) {
  if (!options || options.length === 0) return null;

  const handleClick = (opt: string) => {
    if (mode === 'replace') {
      onSelect(opt);
      return;
    }
    const clean = currentValue.trim();
    const isNoneOption = opt === 'لا يوجد' || opt.toLowerCase() === 'none';
    if (isNoneOption) {
      onSelect(opt);
      return;
    }
    if (!clean || clean === 'لا يوجد' || clean.toLowerCase() === 'none') {
      onSelect(opt);
      return;
    }
    const parts = clean
      .split(/[,،]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.includes(opt)) {
      return;
    }
    const sep = lang === 'ar' ? '، ' : ', ';
    onSelect([...parts, opt].join(sep));
  };

  return (
    <div className={`mt-1.5 flex flex-wrap gap-1.5 ${className}`}>
      {options.slice(0, 12).map((opt) => {
        const active =
          mode === 'replace'
            ? currentValue.trim() === opt
            : currentValue
                .split(/[,،]/)
                .map((s) => s.trim())
                .includes(opt);
        return (
          <button
            key={opt}
            type="button"
            onClick={() => handleClick(opt)}
            className={`cursor-pointer rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
              active
                ? 'border-[#174A78] bg-[#174A78]/10 text-[#0F2A5C]'
                : 'border-[#E1E6EC] bg-[#F8FAFC] text-[#5B6777] hover:border-[#C7A76C] hover:bg-[#FAF6EE] hover:text-[#0F2A5C]'
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}
