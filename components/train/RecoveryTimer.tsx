'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CircleCheck, Pause, Play, SkipForward } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { useNow } from '@/hooks/useNow';
import { playChime } from '@/hooks/useAmbientSound';
import { formatTimer } from '@/lib/dates';
import { useStudyFit, type RecoveryRoutine } from '@/lib/state/studyfit-store';

interface Step {
  title: string;
  cue: string;
  seconds: number;
}

export const ROUTINES: Record<RecoveryRoutine, { title: string; description: string; steps: Step[] }> = {
  guided: {
    title: '5-min Eye & Stretch Recovery',
    description: 'Reset your eyes, neck and breathing between blocks.',
    steps: [
      { title: 'Look far away', cue: 'Find something at least 6 m (20 ft) away and let your eyes soften on it.', seconds: 40 },
      { title: 'Palming', cue: 'Rub your palms warm, cup them over closed eyes. Darkness, slow breaths.', seconds: 40 },
      { title: 'Eye circles', cue: 'Slow circles: five clockwise, five anticlockwise. Then blink gently.', seconds: 30 },
      { title: 'Neck release', cue: 'Ear towards shoulder, hold, switch sides. No forcing.', seconds: 40 },
      { title: 'Shoulder rolls', cue: 'Big slow rolls backwards, then forwards. Drop the shoulders.', seconds: 30 },
      { title: 'Wrists & fingers', cue: 'Extend one arm, gently pull the fingers back. Swap.', seconds: 30 },
      { title: 'Chest opener', cue: 'Clasp hands behind your back, lift slightly, open the chest.', seconds: 30 },
      { title: 'Box breathing', cue: 'In for 4 · hold 4 · out for 4 · hold 4. Repeat.', seconds: 60 },
    ],
  },
  stretch: {
    title: '2-min Desk Stretch',
    description: 'Undo the study slump without leaving your chair.',
    steps: [
      { title: 'Neck tilts', cue: 'Ear to shoulder, slowly, each side.', seconds: 20 },
      { title: 'Shoulder rolls', cue: 'Roll backwards five times, forwards five times.', seconds: 20 },
      { title: 'Seated twist', cue: 'Hand on the opposite knee, rotate gently. Swap sides halfway.', seconds: 30 },
      { title: 'Wrist stretch', cue: 'Arm out, palm up, ease the fingers back. Swap.', seconds: 20 },
      { title: 'Stand & reach', cue: 'Stand tall, interlace fingers, reach for the ceiling and breathe.', seconds: 30 },
    ],
  },
  eyes: {
    title: '20-20-20 Eye Rest',
    description: 'Every 20 minutes, look 20 feet away for 20 seconds.',
    steps: [{ title: 'Look 20 feet away', cue: 'Out of a window or across the room. Blink slowly and let your focus relax.', seconds: 20 }],
  },
};

export function RecoveryTimer() {
  const { recovery, actions } = useStudyFit();
  const now = useNow(250);
  const routine = recovery ? ROUTINES[recovery] : null;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [accumulated, setAccumulated] = useState(0);
  const [done, setDone] = useState(false);
  const logged = useRef(false);

  useEffect(() => {
    if (!recovery) return;
    setStartedAt(Date.now());
    setAccumulated(0);
    setDone(false);
    logged.current = false;
  }, [recovery]);

  const total = useMemo(() => (routine ? routine.steps.reduce((sum, step) => sum + step.seconds, 0) * 1000 : 0), [routine]);
  const elapsed = Math.min(total, accumulated + (startedAt != null ? now.getTime() - startedAt : 0));

  let stepIndex = 0;
  let stepElapsed = elapsed;
  if (routine) {
    for (let i = 0; i < routine.steps.length; i += 1) {
      const length = routine.steps[i].seconds * 1000;
      if (stepElapsed < length || i === routine.steps.length - 1) {
        stepIndex = i;
        break;
      }
      stepElapsed -= length;
    }
  }
  const step = routine?.steps[stepIndex];
  const stepTotal = (step?.seconds ?? 1) * 1000;
  const stepProgress = Math.min(1, stepElapsed / stepTotal);

  useEffect(() => {
    if (!routine || done || total === 0) return;
    if (elapsed >= total && !logged.current) {
      logged.current = true;
      setDone(true);
      setStartedAt(null);
      playChime();
      actions.logRecoveryBreak();
    }
  }, [elapsed, total, routine, done, actions]);

  const paused = startedAt == null && !done;
  const togglePause = () => {
    if (startedAt != null) {
      setAccumulated((value) => value + (Date.now() - startedAt));
      setStartedAt(null);
    } else {
      setStartedAt(Date.now());
    }
  };
  const skip = () => {
    if (!routine) return;
    const remainingInStep = stepTotal - stepElapsed;
    setAccumulated((value) => value + (startedAt != null ? Date.now() - startedAt : 0) + remainingInStep);
    setStartedAt((value) => (value != null ? Date.now() : null));
  };

  const size = 200;
  const r = 88;
  const c = 2 * Math.PI * r;

  return (
    <Sheet
      open={Boolean(routine)}
      onClose={actions.closeRecovery}
      title={routine?.title ?? 'Recovery'}
      description={routine?.description}
      footer={
        done ? (
          <Button variant="primary" className="w-full" onClick={actions.closeRecovery}>
            Back to training
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button variant="secondary" icon={paused ? Play : Pause} className="flex-1" onClick={togglePause}>
              {paused ? 'Resume' : 'Pause'}
            </Button>
            <Button variant="ghost" icon={SkipForward} onClick={skip} disabled={!routine || stepIndex >= routine.steps.length - 1}>
              Skip step
            </Button>
          </div>
        )
      }
    >
      {routine && step ? (
        <div className="flex flex-col items-center py-2 text-center">
          <div className="relative grid place-items-center" style={{ width: size, height: size }}>
            <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#F59E0B" strokeOpacity={0.15} strokeWidth={10} />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke="#F59E0B"
                strokeWidth={10}
                strokeLinecap="round"
                strokeDasharray={c}
                strokeDashoffset={c * (1 - (done ? 1 : stepProgress))}
                style={{ transition: 'stroke-dashoffset 260ms linear' }}
              />
            </svg>
            <AnimatePresence mode="wait">
              {done ? (
                <motion.div key="done" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
                  <CircleCheck className="mx-auto size-12 text-mastery" aria-hidden />
                  <p className="mt-2 text-sm font-semibold text-ink">Recovery logged</p>
                </motion.div>
              ) : (
                <motion.div key={stepIndex} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
                  <p className="text-[44px] font-semibold leading-none tabular-nums text-ink">{formatTimer(stepTotal - stepElapsed)}</p>
                  <p className="mt-2 text-[12px] tabular-nums text-muted">
                    Step {stepIndex + 1} of {routine.steps.length}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {!done ? (
            <>
              <h3 className="mt-5 text-lg font-semibold text-ink">{step.title}</h3>
              <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{step.cue}</p>
              <div className="mt-5 flex gap-1.5" aria-hidden>
                {routine.steps.map((s, index) => (
                  <span key={s.title} className="h-1.5 w-6 rounded-full" style={{ backgroundColor: index <= stepIndex ? '#F59E0B' : 'var(--track)' }} />
                ))}
              </div>
              <p className="mt-4 text-[12px] tabular-nums text-faint">{formatTimer(total - elapsed)} left in routine</p>
            </>
          ) : (
            <p className="mt-5 max-w-xs text-sm text-muted">+1 recovery break on your Wellness ring. Hydrate, then go again.</p>
          )}
        </div>
      ) : null}
    </Sheet>
  );
}
