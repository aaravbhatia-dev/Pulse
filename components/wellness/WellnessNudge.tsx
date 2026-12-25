'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { GlassWater, Moon, MoonStar, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { HYDRATION_GOAL } from '@/lib/constants';
import { SPRING } from '@/lib/motion';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import {
  dueReminder,
  markShown,
  noteGlassLogged,
  readReminderLog,
  REMINDER_COPY,
  showDeviceAlert,
  snoozeWater,
  useWellnessReminderPrefs,
  type ReminderKind,
} from '@/lib/wellnessReminders';

const CHECK_EVERY_MS = 60_000;

const LOOK: Record<ReminderKind, { icon: typeof GlassWater; tint: string }> = {
  water: { icon: GlassWater, tint: '#3B82F6' },
  winddown: { icon: Moon, tint: '#8B5CF6' },
  bedtime: { icon: MoonStar, tint: '#8B5CF6' },
};

/**
 * Shows a water or sleep reminder when one is due. In the app it is a card above the dock;
 * with the app in the background it becomes a device notification (if allowed). Never
 * interrupts a focus session, a debrief or the tour: it waits until they finish.
 */
export function WellnessNudge({ hidden }: { hidden: boolean }) {
  const [prefs] = useWellnessReminderPrefs();
  const { metrics, actions } = useStudyFitData();
  const toast = useToast();
  const glasses = metrics.wellnessToday?.hydrationGlasses ?? 0;
  const [current, setCurrent] = useState<ReminderKind | null>(null);
  const live = useRef({ prefs, glasses, hidden, current });
  live.current = { prefs, glasses, hidden, current };

  // A glass logged anywhere resets the water timer, so reminders never nag right after a drink.
  const lastGlasses = useRef(glasses);
  useEffect(() => {
    if (glasses > lastGlasses.current) {
      noteGlassLogged();
      setCurrent((c) => (c === 'water' ? null : c));
    }
    lastGlasses.current = glasses;
  }, [glasses]);

  useEffect(() => {
    const check = () => {
      const { prefs: p, glasses: g, hidden: h, current: c } = live.current;
      if (c) return;
      const kind = dueReminder(p, readReminderLog(), new Date(), { hydrationDone: g >= HYDRATION_GOAL });
      if (!kind) return;
      if (document.visibilityState === 'hidden') {
        void showDeviceAlert(kind).then((shown) => shown && markShown(kind));
        return;
      }
      if (h) return;
      markShown(kind);
      setCurrent(kind);
    };
    const first = window.setTimeout(check, 4_000);
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  const close = () => setCurrent(null);
  const logGlass = () => {
    actions.adjustHydration(1);
    toast(`Glass logged. ${Math.min(glasses + 1, HYDRATION_GOAL)} of ${HYDRATION_GOAL} today.`, 'success');
    close();
  };
  const later = () => {
    snoozeWater();
    close();
  };

  const kind = current;
  const show = Boolean(kind) && !hidden;
  const look = kind ? LOOK[kind] : null;
  const copy = kind ? REMINDER_COPY[kind] : null;

  return (
    <AnimatePresence>
      {show && kind && look && copy ? (
        <motion.div
          key={kind}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={SPRING.snappy}
          className="fixed inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+5.25rem)] z-50 mx-auto max-w-md print:hidden lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[420px]"
        >
          <div className="relative overflow-hidden rounded-[22px] border border-hairline bg-elevated/95 p-4 shadow-[0_18px_50px_-18px_rgba(0,0,0,0.6)] backdrop-blur-xl">
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full blur-3xl" style={{ backgroundColor: `${look.tint}33` }} />
            <div className="relative flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl" style={{ backgroundColor: `${look.tint}1F`, color: look.tint }}>
                <look.icon className="size-[22px]" strokeWidth={2.2} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[15px] font-bold text-ink">{copy.title}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">{copy.body}</p>
                {kind === 'water' ? (
                  <p className="mt-1.5 text-[12px] tabular-nums text-faint">
                    {glasses} of {HYDRATION_GOAL} glasses today
                  </p>
                ) : null}
              </div>
              <button type="button" onClick={close} aria-label="Dismiss reminder" className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-ink/[0.06] hover:text-ink">
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="relative mt-3 flex gap-2">
              {kind === 'water' ? (
                <>
                  <Button variant="primary" size="sm" icon={GlassWater} className="flex-1" onClick={logGlass}>
                    I had a glass
                  </Button>
                  <Button variant="secondary" size="sm" className="flex-1" onClick={later}>
                    Remind me in 20 min
                  </Button>
                </>
              ) : (
                <Button variant="secondary" size="sm" icon={Moon} className="flex-1" onClick={close}>
                  {kind === 'bedtime' ? 'Good night' : 'Got it'}
                </Button>
              )}
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
