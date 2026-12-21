'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Flame, Moon, Share2, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ActivityRings, RING_STYLES, type RingId } from '@/components/rings/ActivityRings';
import { useShell } from '@/components/shell/ShellContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { RagPill } from '@/components/ui/Chip';
import { SubjectDot } from '@/components/ui/SubjectBadge';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { ANTI_BURNOUT_CAP, MODES, WELLNESS_GOAL_POINTS } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { topicLabel } from '@/lib/syllabus';

export function HeroRingsCard() {
  const { data, metrics } = useStudyFitData();
  const { openCheckIn, openShare } = useShell();
  const desktop = useIsDesktop();
  const [selected, setSelected] = useState<RingId | null>(null);
  const stats = metrics.todayStats;
  const todaysSessions = data.sessions.filter((s) => s.date === metrics.today);
  const checkedIn = Boolean(metrics.wellnessToday?.checkedInAt);

  const rows: { id: RingId; value: number; primary: string; unit: string }[] = [
    { id: 'focus', value: stats.focusPct, primary: `${stats.focusMinutes}`, unit: `/ ${stats.focusGoal} min` },
    { id: 'syllabus', value: stats.syllabusPct, primary: `${stats.syllabusReps}`, unit: `/ ${stats.syllabusGoal} reps` },
    { id: 'wellness', value: stats.wellnessPct, primary: `${Math.round(stats.wellnessScore)}`, unit: `/ ${WELLNESS_GOAL_POINTS} pts` },
  ];

  const toggle = (id: RingId) => setSelected((current) => (current === id ? null : id));

  return (
    <Card className="isolate overflow-hidden">
      {/* Phase 8C: aurora + graph paper behind the day's main moment, kept soft.
          -z-10 inside the isolated card keeps it behind every child, positioned or not. */}
      <div className="pointer-events-none absolute inset-0 -z-10 opacity-60" aria-hidden>
        <div className="motif-aurora" />
        <div className="motif-graph-paper" />
      </div>
      <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
        <ActivityRings
          size={desktop ? 228 : 212}
          stroke={desktop ? 22 : 20}
          selected={selected}
          onSelect={toggle}
          rings={rows.map((row) => ({ id: row.id, value: row.value, ...RING_STYLES[row.id] }))}
        >
          <div className="text-center" aria-label={`${metrics.streak}-day streak`}>
            <Flame className="mx-auto size-[18px] text-brand" strokeWidth={2.4} aria-hidden />
            <div className="type-score mt-0.5 text-[30px] text-ink">{metrics.streak}</div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">{metrics.streak === 1 ? 'day' : 'days'}</div>
          </div>
        </ActivityRings>

        <div className="w-full flex-1 space-y-1.5">
          {rows.map((row) => {
            const style = RING_STYLES[row.id];
            const closed = row.value >= 1;
            const isSelected = selected === row.id;
            return (
              <motion.button
                key={row.id}
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => toggle(row.id)}
                aria-expanded={isSelected}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors',
                  isSelected ? 'bg-ink/[0.06]' : 'hover:bg-ink/[0.04]',
                )}
              >
                <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: `linear-gradient(${style.from}, ${style.to})` }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] text-muted">{style.label}</span>
                  <span className="block text-lg font-semibold leading-tight tabular-nums text-ink">
                    {row.primary}
                    <span className="ml-1 text-sm font-medium text-faint">{row.unit}</span>
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {closed ? (
                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-ink" style={{ backgroundColor: `${style.color}26` }}>
                      <Check className="size-3" strokeWidth={3} style={{ color: style.color }} aria-hidden />
                      Closed
                    </span>
                  ) : (
                    <span className="text-sm font-semibold tabular-nums text-muted">{Math.round(row.value * 100)}%</span>
                  )}
                  <ChevronDown className={cn('size-4 text-faint transition-transform', isSelected && 'rotate-180')} aria-hidden />
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {selected ? (
          <motion.div
            key={selected}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 30 }}
            className="overflow-hidden"
          >
            <div className="mt-5 rounded-2xl border border-hairline bg-fill p-4">
              {selected === 'focus' ? (
                <div className="space-y-2.5">
                  {stats.recoveryMode ? (
                    <p className="flex items-center gap-2 text-[13px] text-muted">
                      <Moon className="size-4 text-wellness" aria-hidden />
                      Recovery mode trimmed today’s target by 25% to {stats.focusGoal} min.
                    </p>
                  ) : null}
                  {todaysSessions.length === 0 ? (
                    <p className="text-sm text-muted">No focus minutes yet. A 25-minute Warm-Up is the easiest way in.</p>
                  ) : (
                    todaysSessions.map((session) => (
                      <div key={session.id} className="flex items-center gap-3 text-sm">
                        <SubjectDot subject={session.subject} />
                        <span className="min-w-0 flex-1 truncate text-ink">
                          {MODES[session.intensity].label} · {topicLabel(session.topicId)}
                        </span>
                        <span className="tabular-nums text-muted">{session.actualMinutes} min</span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
              {selected === 'syllabus' ? (
                <div className="space-y-2.5">
                  <p className="text-[13px] text-muted">Every debriefed session is one topic rep. Your goal scales with your focus target.</p>
                  {todaysSessions.filter((s) => s.debriefCompleted).map((session) => (
                    <div key={session.id} className="flex items-center gap-3 text-sm">
                      <SubjectDot subject={session.subject} />
                      <span className="min-w-0 flex-1 truncate text-ink">{topicLabel(session.topicId)}</span>
                      <RagPill rag={session.confidence} size="sm" />
                    </div>
                  ))}
                </div>
              ) : null}
              {selected === 'wellness' ? (
                <div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      { label: 'Sleep', value: metrics.breakdown.sleep, max: 50 },
                      { label: 'Stress', value: metrics.breakdown.stress, max: 20 },
                      { label: 'Hydration', value: metrics.breakdown.hydration, max: 15 },
                      { label: 'Recovery', value: metrics.breakdown.recovery, max: 15 },
                    ].map((part) => (
                      <div key={part.label}>
                        <div className="flex items-baseline justify-between text-[12px]">
                          <span className="text-muted">{part.label}</span>
                          <span className="tabular-nums text-ink">
                            {Math.round(part.value)}/{part.max}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-wellness/15">
                          <div className="h-full rounded-full bg-wellness" style={{ width: `${(part.value / part.max) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  {!checkedIn ? (
                    <Button variant="tinted" tint="#D97706" size="sm" className="mt-4" icon={Sparkles} onClick={openCheckIn}>
                      10-second check-in
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-hairline pt-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Weekly XP</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="type-score text-[40px] text-ink">{metrics.weekly.xp.toLocaleString()}</span>
            <span className="text-sm font-medium tabular-nums text-mastery">+{stats.xp} today</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {stats.multiplied ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2.5 py-1 text-[11px] font-semibold text-ink">
              <Zap className="size-3 text-brand" strokeWidth={2.75} aria-hidden /> 1.5× Balance
            </span>
          ) : null}
          {stats.capped ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-wellness/15 px-2.5 py-1 text-[11px] font-semibold text-ink"
              title="Wellness ring under 50% or under 6h sleep: competitive XP is capped so the leaderboard never rewards burnout."
            >
              <ShieldCheck className="size-3 text-wellness" strokeWidth={2.75} aria-hidden /> Anti-burnout cap · {ANTI_BURNOUT_CAP} XP
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-muted">
            {metrics.weekly.ringClosurePct}% rings this week
          </span>
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={openShare}
            className="inline-flex items-center gap-1 rounded-full border border-hairline bg-fill px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:bg-ink/[0.07]"
            aria-label="Share today’s rings to Instagram Story"
          >
            <Share2 className="size-3" strokeWidth={2.5} aria-hidden /> Share
          </motion.button>
        </div>
      </div>
      {stats.capped && !checkedIn ? (
        <button type="button" onClick={openCheckIn} className="mt-3 text-left text-[12px] text-muted underline-offset-2 hover:text-ink hover:underline">
          Check in to lift the cap: XP is capped until your Wellness ring passes 50%.
        </button>
      ) : null}
      {selected === null && data.sessions.length === 0 ? (
        <Link href="/training?mode=warmup" className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-2xl bg-brand text-[15px] font-semibold text-white transition active:scale-[0.98]">
          Start your first Warm-Up
        </Link>
      ) : null}
    </Card>
  );
}
