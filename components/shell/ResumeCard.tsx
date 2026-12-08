'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { MoreHorizontal, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ProgressRing } from '@/components/motion/primitives';
import { INTENSITY_COLOR, INTENSITY_ICON } from '@/components/today/TrainingQueue';
import { Button } from '@/components/ui/Button';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { MODES } from '@/lib/constants';
import { SPRING } from '@/lib/motion';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { SUBJECTS } from '@/lib/syllabus';

/**
 * An unfinished session saved on this device waits here instead of taking over the screen:
 * Resume carries on (Focus Lock goes fullscreen again from this tap), Finish logs the minutes
 * already done, Discard throws it away.
 */
export function ResumeCard({ hidden }: { hidden: boolean }) {
  const { pendingResume: pending, actions } = useStudyFit();
  const [options, setOptions] = useState(false);

  useEffect(() => {
    if (!pending) setOptions(false);
  }, [pending]);

  const minutesDone = pending ? Math.floor(pending.accumulatedMs / 60_000) : 0;
  const Icon = pending ? INTENSITY_ICON[pending.intensity] : Play;
  const color = pending ? INTENSITY_COLOR[pending.intensity] : '#FF5A36';

  return (
    <AnimatePresence>
      {pending && !hidden ? (
        <motion.section
          key="resume"
          aria-label="Unfinished session"
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.98 }}
          transition={SPRING.smooth}
          className="fixed inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+5.25rem)] z-40 mx-auto max-w-md print:hidden lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[420px]"
        >
          <div className="rounded-[24px] border border-hairline bg-elevated/95 p-3 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.75)] backdrop-blur-xl backdrop-saturate-150">
            <div className="flex items-center gap-3">
              <ProgressRing value={minutesDone / Math.max(1, pending.plannedMinutes)} size={44} stroke={4} color={color}>
                <Icon className="size-[18px]" style={{ color }} strokeWidth={2.3} aria-hidden />
              </ProgressRing>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-muted">Resume your session?</p>
                <p className="truncate text-[15px] font-semibold leading-tight text-ink">{pending.title}</p>
                <p className="mt-0.5 truncate text-[12px] tabular-nums text-muted">
                  {SUBJECTS[pending.subject]?.short ?? pending.subject} · {MODES[pending.intensity].label} · {minutesDone} of {pending.plannedMinutes} min
                </p>
              </div>
              <Button variant="brand" size="sm" icon={Play} onClick={actions.resumePending} className="h-9 px-3.5">
                Resume
              </Button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => setOptions((v) => !v)}
                aria-expanded={options}
                aria-label={options ? 'Hide options' : 'More options'}
                className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-ink/[0.06] hover:text-ink"
              >
                {options ? <X className="size-4" aria-hidden /> : <MoreHorizontal className="size-4" aria-hidden />}
              </motion.button>
            </div>
            <AnimatePresence initial={false}>
              {options ? (
                <motion.div
                  key="options"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={SPRING.smooth}
                  className="overflow-hidden"
                >
                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-hairline pt-3">
                    <ConfirmButton label="Discard" confirmLabel="Tap again to discard" onConfirm={actions.discardPending} />
                    {minutesDone >= 1 ? (
                      <Button variant="secondary" size="sm" onClick={actions.finishPending}>
                        Finish and debrief
                      </Button>
                    ) : null}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
