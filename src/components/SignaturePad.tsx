import { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool } from 'lucide-react';
import { tr } from '../lib/i18n';
import type { Lang } from '../types';

interface SignaturePadProps {
  lang: Lang;
  value: string;
  onChange: (dataUrl: string) => void;
  height?: number;
}

export function SignaturePad({ lang, value, onChange, height = 148 }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasInkRef = useRef(false);
  const [hasInk, setHasInk] = useState(Boolean(value));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.floor(rect.width || 480));
    canvas.width = w * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#0F2A5C';

    if (value) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, w, height);
        ctx.drawImage(img, 0, 0, w, height);
        hasInkRef.current = true;
        setHasInk(true);
      };
      img.src = value;
    } else {
      ctx.clearRect(0, 0, w, height);
      hasInkRef.current = false;
      setHasInk(false);
    }
  }, [height]);

  useEffect(() => {
    if (!value && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      hasInkRef.current = false;
      setHasInk(false);
    }
  }, [value]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getPoint(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasInkRef.current) {
      hasInkRef.current = true;
      setHasInk(true);
    }
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas || !hasInkRef.current) return;
    onChange(canvas.toDataURL('image/png'));
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    hasInkRef.current = false;
    setHasInk(false);
    onChange('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-[#0F2A5C]">
          <PenTool className="w-3.5 h-3.5 text-[#174A78]" />
          <span>{tr(lang, 'توقيع المريض (لمس / قلم / ماوس)', 'Patient Signature (Touch / Stylus / Mouse)')}</span>
        </span>
        {hasInk && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#B63E3A] hover:bg-[#FCECEB] cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>{tr(lang, 'مسح التوقيع', 'Clear')}</span>
          </button>
        )}
      </div>

      <div className="relative rounded-md border-2 border-dashed border-[#CBD4DF] bg-[#FAFBFD] overflow-hidden">
        <canvas
          ref={canvasRef}
          style={{ height }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="w-full block touch-none cursor-crosshair"
        />
        {!hasInk && (
          <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center text-xs text-[#8A97A8]">
            {tr(lang, 'وقّع هنا بإصبعك أو بقلم الجهاز اللوحي', 'Sign here with finger, stylus, or mouse')}
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-6 bottom-5 border-b border-[#CBD4DF]" />
      </div>
    </div>
  );
}
