/**
 * Small motion helpers. All motion is CSS or requestAnimationFrame, short (≤ 0.8 s), and switched off
 * when the user asks the system for reduced motion. Server rendering always shows the final state.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * A number that counts to its value: from 0 on first show, from the old value when it changes.
 * `format` receives whole minor units (the animation never shows a fraction of an agora).
 */
export function AnimatedNumber({ value, format, duration = 700, className }: { value: number; format: (v: number) => string; duration?: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  const first = useRef(true);

  useLayoutEffect(() => {
    if (reducedMotion()) { setShown(value); from.current = value; return; }
    const start = first.current ? 0 : from.current;
    first.current = false;
    if (start === value) { setShown(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const v = Math.round(start + (value - start) * easeOut(p));
      setShown(v);
      from.current = v;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <span className={className}>{format(shown)}</span>;
}

/** Children rise in one after another. `index` sets the delay step (60 ms each). */
export function Rise({ index = 0, className = '', children, as: Tag = 'div' }: { index?: number; className?: string; children: ReactNode; as?: 'div' | 'section' | 'li' }) {
  return <Tag className={`rise ${className}`} style={{ '--i': index } as CSSProperties}>{children}</Tag>;
}

/** Simple sparkline: draws itself in once. `values` in any unit. */
export function Sparkline({ values, color = 'var(--accent)', height = 30 }: { values: number[]; color?: string; height?: number }) {
  if (values.length < 2) return <div style={{ height }} />;
  const lo = Math.min(...values), hi = Math.max(...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(26 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * 22).toFixed(1)}`).join(' ');
  const area = `0,30 ${pts} 100,30`;
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden="true">
      <polygon points={area} fill={color} opacity="0.08" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="draw" />
    </svg>
  );
}

/** Placeholder shape while data loads. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-xl ${className}`} aria-hidden="true" />;
}
