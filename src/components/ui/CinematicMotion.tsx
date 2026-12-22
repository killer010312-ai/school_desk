import { useEffect, useRef, useState, type ReactNode } from 'react';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mql.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mql.addEventListener?.('change', handler);
    return () => mql.removeEventListener?.('change', handler);
  }, []);
  return reduced;
}

interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  offsetY?: number;
}

/**
 * Compositor-only scroll reveal that guarantees content stays accessible and visible
 * even if IntersectionObserver does not fire or reduced motion is enabled.
 */
export function ScrollReveal({
  children,
  className = '',
  delayMs = 0,
  offsetY = 20,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (reduced) {
      setVisible(true);
      return;
    }
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -36px 0px' },
    );
    obs.observe(node);
    // Safety net so below-the-fold sections are never stuck invisible
    const timer = window.setTimeout(() => setVisible(true), 2200);
    return () => {
      obs.disconnect();
      window.clearTimeout(timer);
    };
  }, [reduced]);

  return (
    <div
      ref={ref}
      style={
        reduced
          ? undefined
          : {
              opacity: visible ? 1 : 0,
              transform: visible ? 'translate3d(0, 0, 0)' : `translate3d(0, ${offsetY}px, 0)`,
              transition: `opacity 680ms cubic-bezier(0.16, 1, 0.3, 1) ${delayMs}ms, transform 680ms cubic-bezier(0.16, 1, 0.3, 1) ${delayMs}ms`,
            }
      }
      className={className}
    >
      {children}
    </div>
  );
}

interface TiltCardProps {
  children: ReactNode;
  className?: string;
  maxDeg?: number;
}

/**
 * Subtle desktop-only 3D perspective card tilt using GPU transforms.
 * Automatically inert on touch devices and when reduced motion is enabled.
 */
export function TiltCard({ children, className = '', maxDeg = 4 }: TiltCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    if (reduced || !ref.current) return;
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * (maxDeg * 2);
    const ry = (px - 0.5) * (maxDeg * 2);
    ref.current.style.transform = `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translate3d(0, -2px, 0)`;
  }

  function handleLeave() {
    if (!ref.current) return;
    ref.current.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)';
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{
        transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        willChange: 'transform',
      }}
      className={className}
    >
      {children}
    </div>
  );
}

interface AnimatedCounterProps {
  value: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
}

/**
 * Animates genuine database-backed numeric values smoothly from 0 when scrolled into view.
 */
export function AnimatedCounter({
  value,
  suffix = '',
  prefix = '',
  durationMs = 850,
  className = '',
}: AnimatedCounterProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState(value === 0 ? 0 : 0);
  const startedRef = useRef(false);

  useEffect(() => {
    const safeTarget = Number.isFinite(value) ? value : 0;
    if (reduced || safeTarget === 0) {
      setDisplay(safeTarget);
      return;
    }

    const startAnimation = () => {
      if (startedRef.current) return;
      startedRef.current = true;
      const startTime = performance.now();
      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(Math.round(safeTarget * eased));
        if (progress < 1) {
          requestAnimationFrame(tick);
        } else {
          setDisplay(safeTarget);
        }
      };
      requestAnimationFrame(tick);
    };

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      startAnimation();
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          startAnimation();
          obs.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    obs.observe(node);
    const fallback = window.setTimeout(startAnimation, 1500);
    return () => {
      obs.disconnect();
      window.clearTimeout(fallback);
    };
  }, [value, durationMs, reduced]);

  // Keep in sync when target value updates after initial animation
  useEffect(() => {
    if (startedRef.current) {
      setDisplay(Number.isFinite(value) ? value : 0);
    }
  }, [value]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {prefix}
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}
