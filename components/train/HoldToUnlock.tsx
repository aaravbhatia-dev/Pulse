'use client';

import { motion } from 'framer-motion';
import { Lock, LockOpen } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { FOCUS_LOCK_HOLD_MS } from '@/lib/constants';
import { cn } from '@/lib/cn';

/**
 * Press-and-hold exit for Focus Lock. A circular ring fills while held; letting go
 * early drains it back to zero, so quitting takes a deliberate 3 seconds.
 * Works with touch, mouse and keyboard (hold Space or Enter).
 */
export function HoldToUnlock({
  onUnlock,
  duration = FOCUS_LOCK_HOLD_MS,
  size = 'lg',
  label,
  className,
}: {
  onUnlock: () => void;
  duration?: number;
  size?: 'lg' | 'sm';
  label?: string;
  className?: string;
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const progressRef = useRef(0);
  const startedAt = useRef(0);
  const frame = useRef<number | null>(null);
  const done = useRef(false);
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;

  const tick = useCallback(() => {
    if (holdingRef.current) {
      const value = Math.min(1, (performance.now() - startedAt.current) / duration);
      progressRef.current = value;
      setProgress(value);
      if (value >= 1 && !done.current) {
        done.current = true;
        holdingRef.current = false;
        setHolding(false);
        frame.current = null;
        navigator.vibrate?.(40);
        onUnlockRef.current();
        // Re-arm for components that stay mounted (e.g. the feature tour demo).
        window.setTimeout(() => {
          done.current = false;
          progressRef.current = 0;
          setProgress(0);
        }, 1200);
        return;
      }
    } else {
      const value = Math.max(0, progressRef.current - 0.05);
      progressRef.current = value;
      setProgress(value);
      if (value <= 0) {
        frame.current = null;
        return;
      }
    }
    frame.current = requestAnimationFrame(tick);
  }, [duration]);

  const loop = useCallback(() => {
    if (frame.current == null) frame.current = requestAnimationFrame(tick);
  }, [tick]);

  const begin = useCallback(() => {
    if (holdingRef.current || done.current) return;
    holdingRef.current = true;
    setHolding(true);
    startedAt.current = performance.now() - progressRef.current * duration; // resume a partial hold
    loop();
  }, [duration, loop]);

  const release = useCallback(() => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);
    loop();
  }, [loop]);

  useEffect(
    () => () => {
      if (frame.current != null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const dimension = size === 'lg' ? 88 : 64;
  const stroke = size === 'lg' ? 5 : 4;
  const r = dimension / 2 - stroke;
  const c = 2 * Math.PI * r;
  const seconds = Math.round(duration / 1000);
  const text = label ?? `Hold ${seconds}s to Unlock`;
  const Icon = progress >= 1 ? LockOpen : Lock;

  return (
    <div className={cn('flex flex-col items-center gap-2', className)}>
      <motion.button
        type="button"
        aria-label={`${text}. Press and hold.`}
        animate={{ scale: holding ? 0.94 : 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 26 }}
        onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          begin();
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onContextMenu={(event: MouseEvent<HTMLButtonElement>) => event.preventDefault()}
        onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
          if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
            event.preventDefault();
            begin();
          }
        }}
        onKeyUp={(event: KeyboardEvent<HTMLButtonElement>) => {
          if (event.key === ' ' || event.key === 'Enter') release();
        }}
        onBlur={release}
        className="relative grid touch-none select-none place-items-center rounded-full border border-hairline bg-fill text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
        style={{ width: dimension, height: dimension, WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      >
        <svg viewBox={`0 0 ${dimension} ${dimension}`} width={dimension} height={dimension} className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx={dimension / 2} cy={dimension / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.1} strokeWidth={stroke} />
          <circle
            cx={dimension / 2}
            cy={dimension / 2}
            r={r}
            fill="none"
            stroke="#FF5A36"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - progress)}
            style={{ opacity: progress > 0.002 ? 1 : 0 }}
          />
        </svg>
        <Icon className={size === 'lg' ? 'size-7' : 'size-5'} strokeWidth={2.2} aria-hidden />
      </motion.button>
      <span className="text-[13px] font-medium tabular-nums text-muted" aria-live="polite">
        {holding ? `Keep holding… ${Math.max(0, Math.ceil(seconds * (1 - progress)))}s` : text}
      </span>
    </div>
  );
}
