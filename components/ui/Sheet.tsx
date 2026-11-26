'use client';

import { AnimatePresence, motion, useDragControls, type PanInfo } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/cn';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Prevent closing via backdrop / swipe / Escape (e.g. the debrief). */
  dismissible?: boolean;
  width?: 'md' | 'lg';
}

/**
 * Bottom sheet on mobile (swipe down to dismiss), slide-over drawer on desktop.
 * Portaled to <body>, scroll-locked, Escape-aware and focus-restoring.
 */
export function Sheet({ open, onClose, title, description, children, footer, dismissible = true, width = 'md' }: SheetProps) {
  const desktop = useIsDesktop();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const dragControls = useDragControls();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      const target = panelRef.current?.querySelector<HTMLElement>('[data-autofocus]');
      (target ?? panelRef.current)?.focus({ preventScroll: true });
    }, 60);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, dismissible, onClose]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (dismissible && (info.offset.y > 120 || info.velocity.y > 600)) onClose();
  };

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[60]" role="presentation">
          <motion.div
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={dismissible ? onClose : undefined}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className={cn(
              'absolute flex flex-col border-hairline bg-elevated text-ink shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.6)] outline-none',
              desktop
                ? cn('inset-y-3 right-3 rounded-[1.75rem] border', width === 'lg' ? 'w-[560px]' : 'w-[460px]')
                : 'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-[1.75rem] border-t',
            )}
            initial={desktop ? { x: '105%' } : { y: '100%' }}
            animate={desktop ? { x: 0 } : { y: 0 }}
            exit={desktop ? { x: '105%' } : { y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 38, mass: 0.9 }}
            drag={desktop || !dismissible ? false : 'y'}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={onDragEnd}
          >
            {/* Swipe-to-dismiss starts only from the grabber/header, so inner content scrolls normally. */}
            <div
              className={cn(!desktop && dismissible && 'touch-none')}
              onPointerDown={(event) => {
                if (!desktop && dismissible) dragControls.start(event);
              }}
            >
            {!desktop ? (
              <div className="flex justify-center pt-2.5" aria-hidden>
                <span className="h-1.5 w-10 rounded-full bg-ink/15" />
              </div>
            ) : null}
            <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-4 sm:px-6">
              <div className="min-w-0">
                <h2 id={titleId} className="text-lg font-semibold text-ink">
                  {title}
                </h2>
                {description ? <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p> : null}
              </div>
              {dismissible ? (
                <button
                  type="button"
                  data-close
                  onClick={onClose}
                  aria-label="Close"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-ink/[0.06] text-muted transition hover:text-ink"
                >
                  <X className="size-4" strokeWidth={2.5} />
                </button>
              ) : null}
            </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">
              {children}
            </div>
            {footer ? (
              <div className="border-t border-hairline px-5 pb-[max(env(safe-area-inset-bottom),1rem)] pt-4 sm:px-6">{footer}</div>
            ) : (
              <div className="pb-[env(safe-area-inset-bottom)]" />
            )}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
