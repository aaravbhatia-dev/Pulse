'use client';

import { GlassWater, HeartPulse, Minus, Move, Plus } from 'lucide-react';
import Link from 'next/link';
import { AnimatedNumber } from '@/components/motion/primitives';
import { RING_STYLES } from '@/components/rings/ActivityRings';
import { useShell } from '@/components/shell/ShellContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PulseLine } from '@/components/ui/PulseLine';
import { HYDRATION_GOAL, WELLNESS_GOAL_POINTS } from '@/lib/constants';
import { useStudyFitData } from '@/lib/state/studyfit-store';

/**
 * The morning wellness check-in. Shown as a prompt until today's check-in is done,
 * then shrinks to the Wellness score with quick water and recovery-break actions.
 */
export function CheckInCard() {
  const { metrics, actions } = useStudyFitData();
  const { openCheckIn } = useShell();
  const log = metrics.wellnessToday;
  const checkedIn = Boolean(log?.checkedInAt);
  const color = RING_STYLES.wellness.color;

  if (!checkedIn) {
    return (
      <Card className="overflow-hidden">
        <PulseLine color={color} className="pointer-events-none absolute right-5 top-5 h-5 w-24 opacity-35" />
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl" style={{ backgroundColor: `${color}22`, color }}>
            <HeartPulse className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-muted">Wellness · 30 seconds</p>
            <h2 className="mt-0.5 font-display text-[19px] font-semibold text-ink">How did you sleep?</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">A quick check-in fills your Wellness ring and tunes today’s plan.</p>
          </div>
        </div>
        <Button variant="tinted" tint="#D97706" size="lg" className="mt-5 w-full" onClick={openCheckIn}>
          Check in
        </Button>
      </Card>
    );
  }

  const glasses = log?.hydrationGlasses ?? 0;
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted">Wellness today</p>
          <p className="mt-0.5 font-display text-[26px] font-semibold leading-tight text-ink">
            <AnimatedNumber value={Math.round(metrics.breakdown.total)} />
            <span className="ml-1 text-[14px] font-medium text-muted">/ {WELLNESS_GOAL_POINTS}</span>
          </p>
        </div>
        <Link href="/progress?view=wellness" className="text-[13px] font-medium text-muted transition hover:text-ink">
          Trends →
        </Link>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-2 text-[14px] text-ink">
          <GlassWater className="size-4 text-focus" aria-hidden />
          <span className="tabular-nums">
            {glasses} / {HYDRATION_GOAL} glasses
          </span>
        </span>
        <Button size="icon" variant="secondary" icon={Minus} className="size-9 rounded-xl" aria-label="Remove a glass of water" onClick={() => actions.adjustHydration(-1)} />
        <Button size="icon" variant="primary" icon={Plus} className="size-9 rounded-xl" aria-label="Add a glass of water" onClick={() => actions.adjustHydration(1)} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" icon={Move} onClick={() => actions.openRecovery('stretch')}>
          2-min stretch break
        </Button>
        <Button variant="ghost" size="sm" onClick={openCheckIn}>
          Update check-in
        </Button>
      </div>
    </Card>
  );
}
