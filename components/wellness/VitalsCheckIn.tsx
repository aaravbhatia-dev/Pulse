'use client';

import { motion } from 'framer-motion';
import { GlassWater, Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Slider } from '@/components/ui/Slider';
import { MOODS, RECOVERY_SLEEP_THRESHOLD, RECOVERY_STRESS_THRESHOLD, STRESS_LABELS } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { todayISO } from '@/lib/dates';
import type { Mood } from '@/lib/types';

const STRESS_COLORS = ['', '#10B981', '#34D399', '#F59E0B', '#F97316', '#EF4444'];

/** 10-second daily vitals check-in: sleep, stress, hydration, mood. */
export function VitalsCheckIn({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, actions } = useStudyFit();
  const [sleep, setSleep] = useState(7.5);
  const [stress, setStress] = useState(2);
  const [glasses, setGlasses] = useState(2);
  const [mood, setMood] = useState<Mood>('calm');

  useEffect(() => {
    if (!open) return;
    const log = data?.wellness[todayISO()];
    setSleep(log?.sleepHours ?? 7.5);
    setStress(log?.stress ?? 2);
    setGlasses(log?.hydrationGlasses ?? 0);
    setMood(log?.mood ?? 'calm');
    // Prefill from today's log each time the drawer opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const willTriggerRecovery = sleep < RECOVERY_SLEEP_THRESHOLD || stress >= RECOVERY_STRESS_THRESHOLD;
  const goal = data?.profile.dailyFocusGoal ?? 90;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Daily vitals check-in"
      description="Ten seconds. Private to you, never shared with your squad."
      footer={
        <Button
          variant="tinted"
          tint="#D97706"
          className="w-full"
          onClick={() => {
            actions.checkIn({ sleepHours: sleep, stress, hydrationGlasses: glasses, mood });
            onClose();
          }}
        >
          Save check-in
        </Button>
      }
    >
      <div className="space-y-6">
        <section>
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-ink">Sleep last night</h3>
            <p className="text-[28px] font-semibold leading-none tabular-nums text-ink">
              {sleep.toFixed(1)}
              <span className="ml-0.5 text-sm font-medium text-muted">h</span>
            </p>
          </div>
          <div className="mt-3">
            <Slider value={sleep} min={3} max={12} step={0.5} onChange={setSleep} accent="#F59E0B" ariaLabel="Hours of sleep" />
          </div>
          <div className="mt-1 flex justify-between text-[11px] tabular-nums text-faint">
            <span>3h</span>
            <span>8h target</span>
            <span>12h</span>
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-ink">Stress level</h3>
          <div className="mt-3 grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((level) => {
              const selected = stress === level;
              return (
                <motion.button
                  key={level}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setStress(level)}
                  aria-pressed={selected}
                  aria-label={`Stress ${level}: ${STRESS_LABELS[level]}`}
                  className={cn('flex flex-col items-center rounded-2xl border py-2.5 transition-colors', selected ? 'border-transparent' : 'border-hairline bg-fill hover:bg-ink/[0.05]')}
                  style={selected ? { backgroundColor: `${STRESS_COLORS[level]}24`, boxShadow: `inset 0 0 0 1.5px ${STRESS_COLORS[level]}` } : undefined}
                >
                  <span className="text-lg font-semibold tabular-nums text-ink">{level}</span>
                  <span className="mt-0.5 text-[10px] leading-tight text-muted">{STRESS_LABELS[level]}</span>
                </motion.button>
              );
            })}
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">Water so far</h3>
            <div className="flex items-center gap-2">
              <Button size="icon" variant="secondary" icon={Minus} className="size-8 rounded-lg" aria-label="One glass less" onClick={() => setGlasses((g) => Math.max(0, g - 1))} />
              <span className="w-14 text-center text-sm font-semibold tabular-nums text-ink">{glasses} / 6</span>
              <Button size="icon" variant="secondary" icon={Plus} className="size-8 rounded-lg" aria-label="One glass more" onClick={() => setGlasses((g) => Math.min(20, g + 1))} />
            </div>
          </div>
          <div className="mt-3 flex gap-1.5">
            {Array.from({ length: 8 }, (_, i) => (
              <motion.button
                key={i}
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={() => setGlasses(i + 1 === glasses ? i : i + 1)}
                aria-label={`${i + 1} glasses`}
                className={cn('grid h-11 flex-1 place-items-center rounded-xl border transition-colors', i < glasses ? 'border-focus/40 bg-focus/15 text-focus' : 'border-hairline bg-fill text-faint')}
              >
                <GlassWater className="size-4" strokeWidth={2.25} />
              </motion.button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-ink">Mood</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {MOODS.map((option) => (
              <Chip key={option.id} selected={mood === option.id} color="#F59E0B" onClick={() => setMood(option.id)}>
                {option.label}
              </Chip>
            ))}
          </div>
        </section>

        {willTriggerRecovery ? (
          <p className="rounded-2xl border border-wellness/30 bg-wellness/[0.08] p-3.5 text-[13px] leading-relaxed text-ink">
            This will switch on <span className="font-semibold">Recovery mode</span>: today’s Focus target drops 25% to{' '}
            <span className="tabular-nums">{Math.max(15, Math.round((goal * 0.75) / 5) * 5)}</span> min and Warm-Ups move ahead of Match Sims.
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
