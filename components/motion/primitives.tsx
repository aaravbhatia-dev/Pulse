'use client';

import { animate, motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { DURATION, EASE_STANDARD, PRESS_SCALE, SPRING, staggerDelay } from '@/lib/motion';

/** A button that presses in slightly (0.97) and springs back. Use for tappable cards and rows. */
export function Pressable({ className, children, ...props }: HTMLMotionProps<'button'>) {
  return (
    <motion.button type="button" whileTap={{ scale: PRESS_SCALE }} transition={SPRING.snappy} className={className} {...props}>
      {children}
    </motion.button>
  );
}

/**
 * Animates between numbers with a gentle spring (XP, minutes, scores). With reduced
 * motion it just shows the value. `fromZero` counts up on first view.
 */
export function AnimatedNumber({
  value,
  format,
  fromZero = false,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  fromZero?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const formatRef = useRef(format ?? ((n: number) => Math.round(n).toLocaleString()));
  formatRef.current = format ?? ((n: number) => Math.round(n).toLocaleString());
  const shown = useRef(fromZero ? 0 : value);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const fmt = formatRef.current;
    if (reduce || shown.current === value) {
      node.textContent = fmt(value);
      shown.current = value;
      return;
    }
    const controls = animate(shown.current, value, {
      ...SPRING.gentle,
      onUpdate: (latest) => {
        node.textContent = fmt(latest);
      },
    });
    shown.current = value;
    return () => controls.stop();
  }, [value, reduce]);

  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {formatRef.current(fromZero && !reduce ? 0 : value)}
    </span>
  );
}

/** Fades a list item in with a 4px rise, staggered by index. Only animates on first mount. */
export function StaggerItem({
  index,
  as = 'li',
  className,
  children,
}: {
  index: number;
  as?: 'li' | 'div';
  className?: string;
  children: ReactNode;
}) {
  const Component = as === 'li' ? motion.li : motion.div;
  return (
    <Component
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.base, ease: EASE_STANDARD, delay: staggerDelay(index) }}
      className={className}
    >
      {children}
    </Component>
  );
}

/** Loading placeholder with a very soft shimmer (still under reduced motion). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'rounded-xl bg-[linear-gradient(90deg,var(--fill)_25%,var(--track)_50%,var(--fill)_75%)] bg-[length:200%_100%] motion-safe:animate-shimmer',
        className,
      )}
    />
  );
}

/** A circle that fills and draws a checkmark when `checked` turns true. */
export function CheckDraw({ checked, size = 22, color = '#10B981', label }: { checked: boolean; size?: number; color?: string; label?: string }) {
  const reduce = useReducedMotion();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={label ?? (checked ? 'Done' : 'Not done')} className="shrink-0">
      <motion.circle
        cx="12"
        cy="12"
        r="10.5"
        initial={false}
        animate={{ fill: checked ? color : 'rgba(0,0,0,0)', stroke: checked ? color : 'var(--hairline-strong)' }}
        strokeWidth="1.5"
        transition={{ duration: DURATION.fast }}
      />
      <motion.path
        // Phase 8C "pencil tick": a hand-drawn check, not a ruler-straight one.
        d="M7.4 12.6c1.1.9 2 1.9 2.8 3.1.2.3.6.3.8 0 1.6-2.9 3.6-5.3 6-7.4"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={false}
        animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
        transition={reduce ? { duration: 0 } : { duration: DURATION.slow, ease: EASE_STANDARD, delay: 0.05 }}
      />
    </svg>
  );
}

/** A single progress ring (used by the Get Started checklist). */
export function ProgressRing({ value, size = 44, stroke = 5, color = '#10B981', children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - clamped) }}
          transition={SPRING.gentle}
        />
      </svg>
      {children ? <div className="absolute inset-0 grid place-items-center">{children}</div> : null}
    </div>
  );
}
