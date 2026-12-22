import { useState } from 'react';
import { Contrast, Columns2, Download, RotateCw, Sun, X, ZoomIn, ZoomOut, RefreshCw } from 'lucide-react';
import { tr } from '../lib/i18n';
import type { Attachment, Lang } from '../types';

interface MedicalImagingViewerProps {
  lang: Lang;
  item: Attachment;
  compareItem?: Attachment | null;
  onClose: () => void;
}

export function MedicalImagingViewer({ lang, item, compareItem, onClose }: MedicalImagingViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [inverted, setInverted] = useState(false);
  const [contrast, setContrast] = useState(105);
  const [brightness, setBrightness] = useState(100);
  const [compareMode, setCompareMode] = useState(Boolean(compareItem));
  const [splitPct, setSplitPct] = useState(50);

  const isPdf = item.mime_type === 'application/pdf' || item.category === 'pdf';

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isPdf || compareMode) return;
    if (e.deltaY === 0) return;
    e.preventDefault();
    setZoom((z) => {
      const next = e.deltaY < 0 ? z + 0.15 : z - 0.15;
      return Math.min(4, Math.max(0.5, Number(next.toFixed(2))));
    });
  };

  const resetControls = () => {
    setZoom(1);
    setRotation(0);
    setInverted(false);
    setContrast(105);
    setBrightness(100);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0B1726]/94 flex flex-col">
      {/* Toolbar */}
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-[#0F2A5C] border-b border-white/10 text-white"
      >
        <div className="min-w-0">
          <h3 className="text-sm font-semibold truncate">{item.title}</h3>
          <div className="text-xs text-white/70 flex items-center gap-2 flex-wrap">
            <span className="tabular-nums">{item.taken_date}</span>
            <span aria-hidden="true">·</span>
            <span>{item.category}</span>
            {item.fdi_number && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">FDI {item.fdi_number}</span>
              </>
            )}
            {item.notes && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-xs">{item.notes}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {!isPdf && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="p-2 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
                title={tr(lang, 'تصغير', 'Zoom Out')}
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                className="p-2 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
                title={tr(lang, 'تكبير', 'Zoom In')}
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="p-2 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
                title={tr(lang, 'تدوير 90°', 'Rotate 90°')}
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setInverted((v) => !v)}
                className={`p-2 rounded-md cursor-pointer ${inverted ? 'bg-[#C7A76C] text-[#0F2A5C]' : 'bg-white/10 hover:bg-white/20'}`}
                title={tr(lang, 'عكس الألوان للأشعة', 'Invert X-Ray')}
              >
                <Contrast className="w-4 h-4" />
              </button>
              {compareItem && (
                <button
                  type="button"
                  onClick={() => setCompareMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    compareMode ? 'bg-[#C7A76C] text-[#0F2A5C]' : 'bg-white/10 hover:bg-white/20'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'مقارنة قبل/بعد', 'Compare')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={resetControls}
                className="p-2 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
                title={tr(lang, 'إعادة الضبط', 'Reset')}
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </>
          )}
          <a
            href={item.url}
            download={item.file_name || `${item.title}.${isPdf ? 'pdf' : 'jpg'}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-medium whitespace-nowrap shrink-0"
            title={tr(lang, 'تنزيل الملف الأصلي', 'Download Original')}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{tr(lang, 'تنزيل', 'Download')}</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-md bg-[#D9534F] hover:bg-[#C1413D] cursor-pointer ms-1"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div
        onWheel={handleWheel}
        className="flex-1 overflow-auto flex items-center justify-center p-6"
      >
        {isPdf ? (
          <iframe src={item.url} title={item.title} className="w-full max-w-4xl h-[80vh] bg-white rounded-lg" />
        ) : compareMode && compareItem ? (
          <div className="w-full max-w-4xl flex flex-col gap-3">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-white/15 bg-black select-none">
              <img
                src={compareItem.url}
                alt={compareItem.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-contain"
              />
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <img
                  src={item.url}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-contain"
                />
              </div>
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#C7A76C] pointer-events-none"
                style={{ left: `${splitPct}%` }}
              />
              <div className="absolute top-3 left-3 px-2.5 py-1 text-xs font-medium bg-black/70 text-white rounded">
                {tr(lang, 'قبل', 'Before')}
              </div>
              <div className="absolute top-3 right-3 px-2.5 py-1 text-xs font-medium bg-[#0F2A5C]/85 text-white rounded">
                {tr(lang, 'بعد', 'After')}
              </div>
            </div>
            <input
              type="range"
              min={5}
              max={95}
              value={splitPct}
              onChange={(e) => setSplitPct(Number(e.target.value))}
              className="w-full accent-[#C7A76C]"
              aria-label="Before and after comparison slider"
            />
          </div>
        ) : (
          <img
            src={item.url}
            alt={item.title}
            referrerPolicy="no-referrer"
            style={{
              transform: `scale(${zoom}) rotate(${rotation}deg)`,
              filter: `${inverted ? 'invert(1)' : ''} contrast(${contrast}%) brightness(${brightness}%)`,
            }}
            className="max-h-[75vh] max-w-full object-contain transition-transform duration-150 rounded select-none"
          />
        )}
      </div>

      {/* Footer Diagnostic Controls */}
      {!isPdf && !compareMode && (
        <div
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className="px-6 py-2.5 bg-[#0F2A5C]/92 border-t border-white/10 flex flex-wrap items-center justify-center gap-6 text-xs text-white/85"
        >
          <label className="inline-flex items-center gap-3">
            <Contrast className="w-3.5 h-3.5 text-[#C7A76C]" />
            <span className="whitespace-nowrap">{tr(lang, 'التباين', 'Contrast')}</span>
            <input
              type="range"
              min={60}
              max={200}
              value={contrast}
              onChange={(e) => setContrast(Number(e.target.value))}
              className="w-36 accent-[#C7A76C]"
            />
            <span className="font-mono tabular-nums w-10 text-end">{contrast}%</span>
          </label>
          <label className="inline-flex items-center gap-3">
            <Sun className="w-3.5 h-3.5 text-[#C7A76C]" />
            <span className="whitespace-nowrap">{tr(lang, 'الإضاءة', 'Brightness')}</span>
            <input
              type="range"
              min={50}
              max={160}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              className="w-36 accent-[#C7A76C]"
            />
            <span className="font-mono tabular-nums w-10 text-end">{brightness}%</span>
          </label>
          <span className="text-[11px] text-white/55 hidden sm:inline">
            {tr(lang, 'استخدم عجلة الفأرة للتكبير والتصغير', 'Scroll mouse wheel to zoom')}
          </span>
        </div>
      )}
    </div>
  );
}
