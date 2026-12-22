import { AlertTriangle, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import type { Lang } from '../types';

interface ConfirmModalProps {
  open: boolean;
  lang: Lang;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  lang,
  title,
  description,
  confirmLabel,
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2A5C]/45 backdrop-blur-[1px] p-4">
      <div
        role="dialog"
        aria-modal="true"
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="w-full max-w-md bg-white rounded-lg border border-[#E1E6EC] shadow-[0_20px_50px_rgba(15,42,92,0.18)] overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 p-5 border-b border-[#E1E6EC]">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                danger ? 'bg-[#FCECEB] text-[#D9534F]' : 'bg-[#EAF1F8] text-[#174A78]'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-[#29323D]">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-[#8CA0B5] hover:text-[#29323D] cursor-pointer p-1"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 text-sm text-[#5B6877] leading-relaxed">{description}</div>
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E1E6EC]">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-[#5B6877] bg-white border border-[#E1E6EC] rounded-md hover:bg-[#F3F5F7] transition-colors cursor-pointer"
          >
            {tr(lang, 'إلغاء', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2 text-sm font-medium text-white rounded-md transition-colors cursor-pointer disabled:opacity-60 ${
              danger ? 'bg-[#D9534F] hover:bg-[#C1413D]' : 'bg-[#174A78] hover:bg-[#123A5E]'
            }`}
          >
            {busy ? tr(lang, 'جاري التنفيذ...', 'Processing...') : confirmLabel || tr(lang, 'تأكيد', 'Confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
