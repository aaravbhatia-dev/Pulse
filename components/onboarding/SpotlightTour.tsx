'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { DURATION, EASE_STANDARD, haptic, SPRING } from '@/lib/motion';
import type { TourStop } from '@/lib/tour';

/**
 * The spotlight: the screen dims to 60%, a rounded cutout highlights the real element and
 * glides between stops, and a small caption card sits beside it. Tabs switch for real
 * underneath. Skip is always there; Esc or a tap outside skips; arrows and swipes move.
 * With one stop it is a feature spotlight ("Got it").
 */

const PAD = 8;
const MARGIN = 16;
const GAP = 14;
const CARD_WIDTH = 340;
const WAIT_MS = 1400;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export type SpotlightEnd = 'done' | 'skipped';

function visibleMatch(selector: string): HTMLElement | null {
  for (const node of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && getComputedStyle(node).visibility !== 'hidden') return node;
  }
  return null;
}

function cornerRadius(node: HTMLElement): number {
  const own = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0;
  const child = node.firstElementChild instanceof HTMLElement ? parseFloat(getComputedStyle(node.firstElementChild).borderTopLeftRadius) || 0 : 0;
  return Math.max(own, child);
}

function boxFor(node: HTMLElement): Box {
  const rect = node.getBoundingClientRect();
  const width = rect.width + PAD * 2;
  const height = rect.height + PAD * 2;
  return { x: rect.left - PAD, y: rect.top - PAD, width, height, radius: Math.min(cornerRadius(node) + PAD, Math.min(width, height) / 2) };
}

const sameBox = (a: Box | null, b: Box | null) =>
  Boolean(a && b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5);

/** Where the caption card goes: below, above or (sidebar items on wide screens) to the right. */
function placeCard(box: Box | null, card: { width: number; height: number }, viewport: { width: number; height: number }) {
  const width = Math.min(CARD_WIDTH, viewport.width - MARGIN * 2);
  if (!box) return { left: (viewport.width - width) / 2, top: (viewport.height - card.height) / 2, width };
  const clampX = (x: number) => Math.min(Math.max(x, MARGIN), viewport.width - MARGIN - width);
  const clampY = (y: number) => Math.min(Math.max(y, MARGIN), viewport.height - MARGIN - card.height);
  if (viewport.width >= 1024 && box.x + box.width < 320 && box.x + box.width + GAP + width + MARGIN <= viewport.width) {
    return { left: box.x + box.width + GAP, top: clampY(box.y + box.height / 2 - card.height / 2), width };
  }
  const below = viewport.height - (box.y + box.height) - GAP - MARGIN;
  const above = box.y - GAP - MARGIN;
  const left = clampX(box.x + box.width / 2 - width / 2);
  if (below >= card.height || below >= above) return { left, top: clampY(box.y + box.height + GAP), width };
  return { left, top: clampY(box.y - GAP - card.height), width };
}

export function SpotlightTour({
  open,
  stops,
  finishLabel = 'Start studying',
  finishRoute,
  onClose,
}: {
  open: boolean;
  stops: readonly TourStop[];
  /** The last button. It only closes the spotlight: it never starts anything. */
  finishLabel?: string;
  /** Where to land when the last stop is finished (e.g. Today). */
  finishRoute?: string;
  onClose: (end: SpotlightEnd) => void;
}) {
  const reduce = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();
  const titleId = useId();
  const bodyId = useId();
  const [mounted, setMounted] = useState(false);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [cardSize, setCardSize] = useState({ width: CARD_WIDTH, height: 150 });
  const cardRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLElement | null>(null);
  const boxRef = useRef<Box | null>(null);
  const swipe = useRef<{ x: number; y: number; swiped: boolean } | null>(null);
  const stop = stops[Math.min(index, stops.length - 1)];
  const last = index >= stops.length - 1;
  const single = stops.length === 1;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setBox(null);
    boxRef.current = null;
  }, [open]);

  const finish = useCallback(
    (end: SpotlightEnd) => {
      if (end === 'done') {
        haptic('success');
        if (finishRoute && pathname !== finishRoute) router.push(finishRoute);
      }
      onClose(end);
    },
    [finishRoute, onClose, pathname, router],
  );

  const go = useCallback(
    (delta: number) => {
      const next = index + delta;
      if (next < 0) return;
      if (next >= stops.length) {
        finish('done');
        return;
      }
      haptic('light');
      setIndex(next);
    },
    [finish, index, stops.length],
  );

  // Switch tabs for real, then find the element (skipping a stop whose element never appears).
  useEffect(() => {
    if (!open || !stop) return;
    let cancelled = false;
    targetRef.current = null;
    if (stop.route && pathname !== stop.route) router.push(stop.route, { scroll: false });
    const started = performance.now();
    let frame = 0;
    const look = () => {
      if (cancelled) return;
      const node = visibleMatch(stop.target);
      if (node) {
        targetRef.current = node;
        const rect = node.getBoundingClientRect();
        if (rect.top < MARGIN || rect.bottom > window.innerHeight - MARGIN) node.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
        return;
      }
      if (performance.now() - started > WAIT_MS) {
        if (index < stops.length - 1) setIndex((i) => i + 1);
        else onClose('done');
        return;
      }
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
    // pathname is read when the stop changes, not tracked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index, stop?.id]);

  // Follow the element every frame: page transitions, scrolling and resizes all move it.
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const tick = () => {
      const node = targetRef.current;
      if (node?.isConnected) {
        const next = boxFor(node);
        if (!sameBox(next, boxRef.current)) {
          boxRef.current = next;
          setBox(next);
        }
      }
      if (window.innerWidth !== viewport.width || window.innerHeight !== viewport.height) setViewport({ width: window.innerWidth, height: window.innerHeight });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [open, viewport.width, viewport.height]);

  // The page underneath can't scroll while the spotlight is up.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  useLayoutEffect(() => {
    const node = cardRef.current;
    if (!open || !node) return;
    const measure = () => setCardSize({ width: node.offsetWidth, height: node.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, index]);

  // Each stop moves focus to its main button, so keyboard and screen-reader users follow along.
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => cardRef.current?.querySelector<HTMLButtonElement>('[data-primary]')?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(id);
  }, [open, index]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish('skipped');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish, go, open]);

  // Tab stays inside the card.
  const trapFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !cardRef.current) return;
    const focusable = Array.from(cardRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const end = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      end.focus();
    } else if (!event.shiftKey && document.activeElement === end) {
      event.preventDefault();
      first.focus();
    }
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    swipe.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY, swiped: false } : null;
  };
  const onPointerUp = (event: ReactPointerEvent) => {
    const start = swipe.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(event.clientY - start.y) * 1.5) {
      start.swiped = true;
      go(dx < 0 ? 1 : -1);
    }
  };

  // A tap on the highlighted element moves on; anywhere else on the dim skips.
  const onBackdropClick = (event: ReactMouseEvent) => {
    if (swipe.current?.swiped) {
      swipe.current = null;
      return;
    }
    const b = boxRef.current;
    const inside = b && event.clientX >= b.x && event.clientX <= b.x + b.width && event.clientY >= b.y && event.clientY <= b.y + b.height;
    if (inside) go(1);
    else finish('skipped');
  };

  if (!mounted || !stop) return null;
  const place = placeCard(box, cardSize, viewport.width ? viewport : { width: window.innerWidth, height: window.innerHeight });
  const glide = reduce ? { duration: 0 } : SPRING.smooth;
  const hole = box ?? { x: place.left + place.width / 2, y: place.top, width: 0, height: 0, radius: 0 };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="spotlight"
          className="fixed inset-0 z-[85] touch-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? DURATION.fast : DURATION.base, ease: EASE_STANDARD }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
        >
          <svg className="absolute inset-0 size-full" aria-hidden onClick={onBackdropClick}>
            <defs>
              <mask id={`${titleId}-mask`}>
                <rect width="100%" height="100%" fill="white" />
                <motion.rect initial={false} animate={{ x: hole.x, y: hole.y, width: hole.width, height: hole.height, rx: hole.radius }} transition={glide} fill="black" />
              </mask>
            </defs>
            <rect width="100%" height="100%" fill="rgba(0,0,0,0.6)" mask={`url(#${titleId}-mask)`} />
          </svg>
          {box ? (
            <motion.div
              aria-hidden
              className="pointer-events-none absolute left-0 top-0"
              initial={false}
              animate={{ x: box.x, y: box.y, width: box.width, height: box.height, borderRadius: box.radius }}
              transition={glide}
              style={{ boxShadow: '0 0 0 1.5px rgba(255,255,255,0.75), 0 0 36px 6px rgba(59,130,246,0.32)' }}
            />
          ) : null}

          <motion.div
            ref={cardRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={bodyId}
            onKeyDown={trapFocus}
            onClick={(event) => event.stopPropagation()}
            className="absolute left-0 top-0 rounded-[22px] border border-hairline bg-elevated p-4 text-ink shadow-[0_24px_70px_-20px_rgba(0,0,0,0.75)]"
            style={{ width: place.width }}
            initial={false}
            animate={{ x: place.left, y: place.top, opacity: box ? 1 : 0 }}
            transition={reduce ? { duration: DURATION.fast } : SPRING.smooth}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={stop.id}
                initial={{ opacity: 0, y: reduce ? 0 : 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduce ? 0 : -4 }}
                transition={{ duration: DURATION.fast, ease: EASE_STANDARD }}
                aria-live="polite"
              >
                <h2 id={titleId} className="text-[17px] font-semibold leading-snug">
                  {stop.title}
                </h2>
                <p id={bodyId} className="mt-1 text-[14px] leading-relaxed text-muted">
                  {stop.body}
                  {single ? null : <span className="sr-only">{` Step ${index + 1} of ${stops.length}.`}</span>}
                </p>
              </motion.div>
            </AnimatePresence>
            <div className="mt-4 flex items-center gap-2">
              {single ? null : (
                <div className="mr-auto flex items-center gap-1.5" aria-hidden>
                  {stops.map((s, i) => (
                    <motion.span
                      key={s.id}
                      className={cn('h-1.5 rounded-full', i === index ? 'bg-ink' : 'bg-ink/20')}
                      initial={false}
                      animate={{ width: i === index ? 16 : 6 }}
                      transition={SPRING.snappy}
                    />
                  ))}
                </div>
              )}
              {single ? null : (
                <Button variant="ghost" size="sm" onClick={() => finish('skipped')}>
                  Skip
                </Button>
              )}
              <Button data-primary variant={last ? 'brand' : 'primary'} size="sm" className={cn('min-w-[5.5rem]', single && 'ml-auto')} onClick={() => go(1)}>
                {last ? finishLabel : 'Next'}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
