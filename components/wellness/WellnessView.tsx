'use client';

import { motion } from 'framer-motion';
import { Activity, Eye, GlassWater, HeartPulse, Minus, Move, Plus, Sparkles, Timer } from 'lucide-react';
import { useEffect } from 'react';
import { ActivityRings, RING_STYLES } from '@/components/rings/ActivityRings';
import { useShell } from '@/components/shell/ShellContext';
import { RecoveryBanner } from '@/components/today/Banners';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { HYDRATION_GOAL, MOODS, STRESS_LABELS, WELLNESS_GOAL_POINTS } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { formatClock } from '@/lib/dates';
import { useStudyFitData, type RecoveryRoutine } from '@/lib/state/studyfit-store';
import { ReminderSettings } from './ReminderSettings';
import { SleepTrend } from './SleepTrend';

const TOOLS: { routine: RecoveryRoutine; title: string; detail: string; minutes: string; icon: typeof Eye; color: string }[] = [
  { routine: 'stretch', title: 'Desk stretch', detail: 'Neck, shoulders, spine, wrists', minutes: '2:00', icon: Move, color: '#10B981' },
  { routine: 'eyes', title: '20-20-20 eye rest', detail: 'Look 20 ft away for 20 s', minutes: '0:20', icon: Eye, color: '#3B82F6' },
  { routine: 'guided', title: 'Eye & stretch reset', detail: 'Guided 8-step routine', minutes: '5:00', icon: Sparkles, color: '#F59E0B' },
];

/** Today's recovery breakdown, hydration, recovery tools and sleep trend. Lives in Progress → Wellness. */
export function WellnessPanel() {
  const { metrics, actions } = useStudyFitData();
  const { openCheckIn } = useShell();
  const log = metrics.wellnessToday;
  const checkedIn = Boolean(log?.checkedInAt);
  const breakdown = metrics.breakdown;
  const pct = metrics.todayStats.wellnessPct;

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('checkin') === '1') openCheckIn();
  }, [openCheckIn]);

  const parts = [
    { label: 'Sleep', value: breakdown.sleep, max: 50, detail: log?.sleepHours != null ? `${log.sleepHours}h` : 'Not logged' },
    { label: 'Stress', value: breakdown.stress, max: 20, detail: log?.stress != null ? `${log.stress}/5 · ${STRESS_LABELS[log.stress]}` : 'Not logged' },
    { label: 'Hydration', value: breakdown.hydration, max: 15, detail: `${log?.hydrationGlasses ?? 0} of ${HYDRATION_GOAL} glasses` },
    { label: 'Recovery', value: breakdown.recovery, max: 15, detail: `${log?.recoveryBreaks ?? 0} of 2 breaks` },
  ];
  const glasses = log?.hydrationGlasses ?? 0;

  return (
    <>
      <div className="space-y-4">
        <RecoveryBanner />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="min-w-0 lg:col-span-7">
            <CardHeader
              icon={HeartPulse}
              iconColor="#F59E0B"
              eyebrow={checkedIn && log?.checkedInAt ? `Checked in at ${formatClock(new Date(log.checkedInAt))}` : 'Not checked in yet'}
              title="Today’s recovery"
              action={
                <Button variant={checkedIn ? 'secondary' : 'tinted'} tint="#D97706" size="sm" icon={Activity} onClick={openCheckIn}>
                  {checkedIn ? 'Update' : 'Check in'}
                </Button>
              }
            />
            <div className="flex flex-col items-center gap-6 sm:flex-row">
              <ActivityRings size={150} stroke={18} rings={[{ id: 'wellness', value: pct, ...RING_STYLES.wellness }]}>
                <div className="text-center">
                  <p className="text-[28px] font-semibold leading-none tabular-nums text-ink">{Math.round(breakdown.total)}</p>
                  <p className="mt-1 text-[11px] tabular-nums text-muted">/ {WELLNESS_GOAL_POINTS} pts</p>
                </div>
              </ActivityRings>
              <div className="w-full flex-1 space-y-3">
                {parts.map((part) => (
                  <div key={part.label}>
                    <div className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="font-medium text-ink">{part.label}</span>
                      <span className="truncate text-[12px] text-muted">
                        {part.detail} · <span className="tabular-nums text-ink">{Math.round(part.value)}/{part.max}</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-wellness/15">
                      <motion.div className="h-full rounded-full bg-wellness" initial={{ width: 0 }} animate={{ width: `${(part.value / part.max) * 100}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {log?.mood ? (
              <p className="mt-4 text-[13px] text-muted">
                Mood: <span className="font-medium text-ink">{MOODS.find((m) => m.id === log.mood)?.label}</span>
              </p>
            ) : null}
            <div className="mt-5 rounded-2xl border border-hairline bg-fill p-4">
              <p className="text-[13px] font-semibold text-ink">Adaptive workload engine</p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">
                Under 6h of sleep or stress at 4+? StudyFit trims your Focus target by 25%, shows a recovery banner and puts Warm-Ups ahead of Match Sims. If your
                Wellness ring is under 50%, squad XP is capped so the leaderboard never rewards all-nighters.
              </p>
            </div>
          </Card>

          <div className="min-w-0 space-y-4 lg:col-span-5">
            <Card>
              <CardHeader
                icon={GlassWater}
                iconColor="#3B82F6"
                eyebrow="Hydration"
                title={
                  <span className="tabular-nums">
                    {glasses} / {HYDRATION_GOAL} glasses
                  </span>
                }
                action={
                  <div className="flex gap-1.5">
                    <Button size="icon" variant="secondary" icon={Minus} className="size-9 rounded-xl" aria-label="Remove a glass" onClick={() => actions.adjustHydration(-1)} />
                    <Button size="icon" variant="primary" icon={Plus} className="size-9 rounded-xl" aria-label="Add a glass" onClick={() => actions.adjustHydration(1)} />
                  </div>
                }
              />
              <div className="flex gap-1.5">
                {Array.from({ length: HYDRATION_GOAL }, (_, i) => (
                  <motion.div
                    key={i}
                    className={cn('h-12 flex-1 rounded-xl border', i < glasses ? 'border-focus/40' : 'border-hairline bg-fill')}
                    initial={false}
                    animate={{ backgroundColor: i < glasses ? 'rgba(59,130,246,0.22)' : 'rgba(0,0,0,0)' }}
                  />
                ))}
              </div>
            </Card>

            <Card>
              <CardHeader icon={Timer} iconColor="#10B981" eyebrow="Counts toward your Wellness ring" title="Active recovery" />
              <div className="space-y-2">
                {TOOLS.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <motion.button
                      key={tool.routine}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => actions.openRecovery(tool.routine)}
                      className="flex w-full items-center gap-3 rounded-2xl border border-hairline bg-fill p-3 text-left transition-colors hover:bg-ink/[0.05]"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: `${tool.color}1F`, color: tool.color }}>
                        <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold text-ink">{tool.title}</span>
                        <span className="block text-[12px] text-muted">{tool.detail}</span>
                      </span>
                      <span className="text-[13px] font-semibold tabular-nums text-muted">{tool.minutes}</span>
                    </motion.button>
                  );
                })}
              </div>
            </Card>
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-7">
            <SleepTrend />
            <ReminderSettings />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <Card>
              <CardHeader icon={Activity} iconColor="#F59E0B" eyebrow="This week" title="Recovery days" />
              <ul className="space-y-2">
                {metrics.weekly.days.map((day) => (
                  <li key={day.date} className="flex items-center gap-3 text-[13px]">
                    <span className="w-24 shrink-0 text-muted">{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-wellness/15">
                      <div className="h-full rounded-full bg-wellness" style={{ width: `${Math.min(1, day.wellnessPct) * 100}%` }} />
                    </div>
                    <span className="w-10 text-right tabular-nums text-ink">{Math.round(Math.min(1, day.wellnessPct) * 100)}%</span>
                    {day.recoveryMode ? <span className="rounded-full bg-wellness/15 px-1.5 py-0.5 text-[10px] font-semibold text-ink">Recovery</span> : <span className="w-[58px]" />}
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
