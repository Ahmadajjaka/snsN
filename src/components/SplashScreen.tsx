import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../types';

interface SplashScreenProps {
  lang: Lang;
  version: string;
  onReady: (defaultLang: Lang) => void;
}

const END = 8.4;
const CX = 640;
const CY = 322;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const eo3 = (x: number) => 1 - Math.pow(1 - x, 3);
const eio3 = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const eback = (x: number) => {
  const c = 1.70158;
  const c3 = c + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};

export function SplashScreen({ lang, version, onReady }: SplashScreenProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<SVGRectElement>(null);
  const toothRef = useRef<SVGGElement>(null);
  const sparkRef = useRef<SVGGElement>(null);
  const faceRef = useRef<SVGGElement>(null);
  const arcsRef = useRef<SVGGElement>(null);
  const arcRef = useRef<SVGCircleElement>(null);
  const eLRef = useRef<SVGCircleElement>(null);
  const eRRef = useRef<SVGCircleElement>(null);
  const smileRef = useRef<SVGPathElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const subrowRef = useRef<HTMLDivElement>(null);
  const ruleRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const loaderRef = useRef<HTMLDivElement>(null);
  const bfRef = useRef<HTMLDivElement>(null);
  const bsRef = useRef<HTMLDivElement>(null);
  const foot1Ref = useRef<HTMLDivElement>(null);
  const foot2Ref = useRef<HTMLDivElement>(null);

  const [initError, setInitError] = useState<string | null>(null);
  const [initDone, setInitDone] = useState(false);
  const [dbStatusText, setDbStatusText] = useState(lang === 'ar' ? 'جاري تهيئة قاعدة البيانات المحلية' : 'Initializing local database');
  const [displayPct, setDisplayPct] = useState(0);
  const [fadeOut, setFadeOut] = useState(false);

  const realProgressRef = useRef(0.08);
  const serverLangRef = useRef<Lang>(lang);
  const finishedRef = useRef(false);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFadeOut(true);
    window.setTimeout(() => onReady(serverLangRef.current), 360);
  };

  // Real startup initialization check against SQLite backend
  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        realProgressRef.current = 0.25;
        const res = await fetch('/api/health');
        realProgressRef.current = 0.65;
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          ok: boolean;
          database?: { tables: number; integrity: string; patients: number };
          defaultLanguage?: Lang;
        };
        if (!data.ok) throw new Error('Database health check failed');
        if (data.defaultLanguage === 'en' || data.defaultLanguage === 'ar') {
          serverLangRef.current = data.defaultLanguage;
        }
        realProgressRef.current = 1;
        if (active) {
          setDbStatusText(
            lang === 'ar'
              ? `✓ النظام جاهز — ${data.database?.tables ?? 0} جدولاً · فحص السلامة: ${data.database?.integrity ?? 'ok'}`
              : `✓ System Ready — ${data.database?.tables ?? 0} tables · Integrity: ${data.database?.integrity ?? 'ok'}`,
          );
          setInitDone(true);
        }
      } catch (err) {
        if (active) {
          setInitError((err as Error).message || 'Could not reach local database server');
        }
      }
    }
    boot();
    return () => {
      active = false;
    };
  }, [lang]);

  // Exact animated winking-smile-to-tooth sequence from DR_MAYSAM_smile_splash
  useEffect(() => {
    const frame = frameRef.current;
    const stage = stageRef.current;
    if (!frame || !stage) return;

    const fit = () => {
      const scale = Math.max(frame.clientWidth / 1280, frame.clientHeight / 720);
      const tx = (frame.clientWidth - 1280 * scale) / 2;
      const ty = (frame.clientHeight - 720 * scale) / 2;
      stage.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(frame);

    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let t = reduced ? END : 0;
    let last: number | null = null;
    let rafId = 0;

    const renderFrame = (time: number) => {
      const ax = CX - 332 * eio3(prog(time, 3.3, 4.1));
      const ay = CY;

      // Navy cover shrinks into the tooth mark
      const e = eio3(prog(time, 2.4, 3.3));
      let s = 14 * Math.pow(1.1 / 14, e);
      if (time > 3.3) {
        const b = time - 3.3;
        s *= 1 + 0.05 * Math.exp(-b * 5) * Math.sin(b * 14);
      }
      toothRef.current?.setAttribute('transform', `translate(${ax} ${ay}) scale(${s}) translate(-100 -112)`);
      if (coverRef.current) coverRef.current.style.display = s > 11.5 ? 'block' : 'none';

      // Sparkle on top right of tooth
      const sp = eo3(prog(time, 4.1, 4.7));
      const tw = 1 + 0.2 * Math.sin(time * 3.2);
      sparkRef.current?.setAttribute(
        'transform',
        `translate(${ax + 88} ${ay - 88}) rotate(${time * 20}) scale(${sp * tw * 0.9})`,
      );

      // Smiley face scale & slight wink tilt
      const ant = 0.08 * Math.sin(Math.PI * prog(time, 2.15, 2.5));
      const fs = 1 - 0.42 * e + ant;
      const tilt = -5 * Math.sin(Math.PI * prog(time, 1.95, 2.45));
      faceRef.current?.setAttribute('transform', `translate(${ax} ${ay}) rotate(${tilt}) scale(${fs})`);

      // Spinning white arcs collapse into eyes
      const spin = 540 * eo3(prog(time, 0, 1.15));
      const r = 70 - 62 * eio3(prog(time, 0.4, 1.05));
      const len = 0.2 * (1 - eio3(prog(time, 0.65, 1.05))) + 0.002;
      arcRef.current?.setAttribute('r', String(r));
      arcRef.current?.setAttribute('stroke-dasharray', `${len} ${1 / 3 - len}`);
      arcsRef.current?.setAttribute('transform', `rotate(${spin})`);
      if (arcsRef.current) {
        arcsRef.current.style.opacity = String(eo3(prog(time, 0, 0.2)) * (1 - prog(time, 0.95, 1.15)));
      }

      // Eyes pop & right eye winks
      const pe = prog(time, 0.95, 1.45);
      const eb = pe > 0 ? eback(pe) : 0;
      const vanish = 1 - eo3(prog(time, 2.65, 3.1));
      const k = Math.max(0, eb) * vanish;
      const ex = 28 * Math.max(0, eb);
      const ey = -16 * Math.max(0, eb);
      eLRef.current?.setAttribute('cx', String(-ex));
      eLRef.current?.setAttribute('cy', String(ey));
      eLRef.current?.setAttribute('transform', `translate(${-ex} ${ey}) scale(${k}) translate(${ex} ${-ey})`);
      const w = eo3(prog(time, 1.95, 2.15));
      eRRef.current?.setAttribute('cx', String(ex));
      eRRef.current?.setAttribute('cy', String(ey));
      eRRef.current?.setAttribute(
        'transform',
        `translate(${ex} ${ey}) scale(${k * (1 + 0.3 * w)} ${k * (1 - 0.78 * w)}) translate(${-ex} ${-ey})`,
      );

      // Smile path grows from center dot
      const L = Math.max(0.001, eo3(prog(time, 1.2, 1.8)));
      smileRef.current?.setAttribute('stroke-dasharray', `${L} 2`);
      smileRef.current?.setAttribute('stroke-dashoffset', String(-(0.5 - L / 2)));
      if (smileRef.current) smileRef.current.style.opacity = String(prog(time, 1.15, 1.25));

      // Horizontal wipe reveal for DR MAYSAM lockup
      const tp = eio3(prog(time, 3.55, 4.45));
      if (titleRef.current) {
        titleRef.current.style.clipPath = `inset(-12px ${(1 - tp) * 100}% -12px 0)`;
        titleRef.current.style.transform = `translateX(${(1 - tp) * -36}px)`;
      }
      const sb = eo3(prog(time, 4.15, 4.85));
      if (subrowRef.current) {
        subrowRef.current.style.opacity = String(sb);
        subrowRef.current.style.transform = `translateY(${(1 - sb) * 12}px)`;
      }
      if (ruleRef.current) ruleRef.current.style.transform = `scaleX(${eo3(prog(time, 4.15, 4.75))})`;
      const tg = eio3(prog(time, 4.75, 5.55));
      if (tagRef.current) {
        tagRef.current.style.opacity = tg > 0 ? '1' : '0';
        tagRef.current.style.clipPath = `inset(-10px ${(1 - tg) * 100}% -10px 0)`;
      }

      // Loader bar tied to real DB readiness
      if (loaderRef.current) loaderRef.current.style.opacity = String(eo3(prog(time, 5.0, 5.5)));
      const animPct = eo3(prog(time, 5.1, 7.6));
      const pct = Math.min(realProgressRef.current, animPct);
      if (bfRef.current) bfRef.current.style.transform = `scaleX(${pct})`;
      if (bsRef.current) {
        bsRef.current.style.left = `${((time * 0.6) % 1.5) * 560 - 120}px`;
        bsRef.current.style.opacity = pct < 1 ? '0.9' : '0';
      }
      setDisplayPct(Math.round(pct * 100));

      const fa = eo3(prog(time, 4.7, 5.3));
      if (foot1Ref.current) foot1Ref.current.style.opacity = String(fa);
      if (foot2Ref.current) foot2Ref.current.style.opacity = String(fa);
    };

    const tick = (now: number) => {
      if (last !== null && !reduced) {
        t = Math.min(END, t + (now - last) / 1000);
      }
      last = now;
      renderFrame(t);
      if (t >= END && realProgressRef.current >= 1) {
        finish();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    renderFrame(t);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div
      ref={frameRef}
      dir="ltr"
      className={`fixed inset-0 z-50 overflow-hidden bg-white transition-opacity duration-300 ${
        fadeOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div
        ref={stageRef}
        className="absolute left-0 top-0 w-[1280px] h-[720px] origin-top-left bg-white"
      >
        <svg className="absolute left-0 top-0 w-[1280px] h-[720px]" viewBox="0 0 1280 720" aria-hidden="true">
          <rect ref={coverRef} x="-10" y="-10" width="1300" height="740" fill="#0f2a5c" />
          <g ref={toothRef}>
            <path
              d="M100 22C78 4 40 6 28 40C18 70 36 100 40 130C44 165 42 215 58 228C72 238 80 200 88 172C92 158 108 158 112 172C120 200 128 238 142 228C158 215 156 165 160 130C164 100 182 70 172 40C160 6 122 4 100 22Z"
              fill="#0f2a5c"
              stroke="#0f2a5c"
              strokeWidth="10"
              strokeLinejoin="round"
            />
          </g>
          <g ref={sparkRef}>
            <path
              d="M0 -16C2 -5 5 -2 16 0C5 2 2 5 0 16C-2 5 -5 2 -16 0C-5 -2 -2 -5 0 -16Z"
              fill="#f1d891"
              stroke="#b88a3a"
              strokeWidth="1"
            />
          </g>
          <g ref={faceRef}>
            <g ref={arcsRef}>
              <circle
                ref={arcRef}
                cx="0"
                cy="0"
                r="70"
                fill="none"
                stroke="#fff"
                strokeWidth="9"
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="0.2 0.1333"
              />
            </g>
            <circle ref={eLRef} r="7" fill="#fff" />
            <circle ref={eRRef} r="7" fill="#fff" />
            <path
              ref={smileRef}
              d="M-40 14Q0 58 40 14"
              fill="none"
              stroke="#fff"
              strokeWidth="9"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="0.001 2"
            />
          </g>
        </svg>

        {/* Brand Lockup */}
        <div className="absolute left-[427px] top-[236px] w-[760px]">
          <div
            ref={titleRef}
            className="text-[96px] leading-none font-bold tracking-[0.03em] text-[#0f2a5c] whitespace-nowrap"
            style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
          >
            DR MAYSAM
          </div>
          <div ref={subrowRef} className="mt-4 flex items-center gap-4">
            <div ref={ruleRef} className="w-[92px] h-[2px] bg-[#c39a45] origin-left" />
            <div
              className="text-[24px] leading-tight text-[#3a4d7a] tracking-[0.06em] whitespace-nowrap"
              style={{ fontFamily: '"Jost", sans-serif' }}
            >
              Dental Clinic Management System
            </div>
          </div>
          <div
            ref={tagRef}
            className="mt-3.5 text-[42px] leading-snug text-[#b4863a] whitespace-nowrap pr-3"
            style={{ fontFamily: '"Pinyon Script", cursive' }}
          >
            Where Beauty Meets Dentistry
          </div>
        </div>

        {/* Real Initialization Loader */}
        <div ref={loaderRef} className="absolute left-0 right-0 top-[562px] flex flex-col items-center gap-3.5">
          <div className="relative w-[440px] h-[6px] rounded-[3px] bg-[#0f2a5c]/12 overflow-hidden">
            <div
              ref={bfRef}
              className="absolute inset-0 origin-left rounded-[3px]"
              style={{ background: 'linear-gradient(90deg, #0f2a5c, #2a5db0 70%, #c39a45)' }}
            />
            <div
              ref={bsRef}
              className="absolute top-0 bottom-0 w-[90px]"
              style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.75), transparent)' }}
            />
          </div>
          <div
            className="flex items-center gap-3 text-[18px] font-medium text-[#3a4d7a]"
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
          >
            <span>{initError ? (lang === 'ar' ? `خطأ في التهيئة: ${initError}` : `Init error: ${initError}`) : dbStatusText}</span>
            <span className="text-[14px] text-[#6d7fa8] tabular-nums" dir="ltr">
              {displayPct}%
            </span>
          </div>
          {initError && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-1 px-4 py-1.5 text-sm font-medium text-white bg-[#D9534F] rounded-md cursor-pointer hover:opacity-90"
            >
              {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
            </button>
          )}
        </div>

        <div
          ref={foot1Ref}
          className="absolute left-[44px] bottom-[16px] text-[13px] tracking-[0.08em] text-[#8a97b5]"
          style={{ fontFamily: '"Jost", sans-serif' }}
        >
          © 2026 DR MAYSAM
        </div>
        <div
          ref={foot2Ref}
          className="absolute right-[44px] bottom-[16px] text-[13px] tracking-[0.08em] text-[#8a97b5]"
          style={{ fontFamily: '"Jost", sans-serif' }}
        >
          Version {version}
        </div>
      </div>

      {/* Subtle Skip Button when real DB init succeeds */}
      {initDone && !initError && (
        <button
          type="button"
          onClick={finish}
          className="fixed bottom-6 right-6 z-60 px-4 py-2 text-xs font-medium text-[#174A78] bg-white/90 border border-[#E1E6EC] rounded-md hover:bg-[#EAF1F8] transition-colors cursor-pointer"
        >
          {lang === 'ar' ? 'دخول مباشر ←' : 'Enter Now →'}
        </button>
      )}
    </div>
  );
}
