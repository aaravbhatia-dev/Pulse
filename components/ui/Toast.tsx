'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { TriangleAlert, Check, Info, Zap } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type ToastTone = 'default' | 'success' | 'error' | 'xp';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

type ToastFn = (message: string, tone?: ToastTone) => void;

const ToastContext = createContext<ToastFn>(() => undefined);

const ICONS = { default: Info, success: Check, error: TriangleAlert, xp: Zap } as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const toast = useCallback<ToastFn>((message, tone = 'default') => {
    counter.current += 1;
    const id = counter.current;
    setItems((current) => [...current.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), tone === 'error' ? 6000 : 3800);
  }, []);

  const value = useMemo(() => toast, [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-0 z-[90] flex flex-col items-center gap-2 px-4 pt-[max(env(safe-area-inset-top),0.75rem)]"
      >
        <AnimatePresence initial={false}>
          {items.map((item) => {
            const Icon = ICONS[item.tone];
            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: -16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border border-hairline bg-elevated/95 px-4 py-2.5 text-sm text-ink shadow-[0_12px_40px_-12px_rgba(0,0,0,0.5)] backdrop-blur-xl"
                role="status"
              >
                <span
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full',
                    item.tone === 'success' && 'bg-mastery/15 text-mastery',
                    item.tone === 'error' && 'bg-red-500/15 text-red-400',
                    item.tone === 'xp' && 'bg-brand/15 text-brand',
                    item.tone === 'default' && 'bg-focus/15 text-focus',
                  )}
                >
                  <Icon className="size-3.5" strokeWidth={2.5} />
                </span>
                <span className="leading-snug">{item.message}</span>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastFn {
  return useContext(ToastContext);
}
