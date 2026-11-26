'use client';

import { motion } from 'framer-motion';
import { BedDouble, Moon } from 'lucide-react';
import { Countdown } from '@/components/ui/Countdown';
import { SUBJECTS } from '@/lib/syllabus';
import { useStudyFitData } from '@/lib/state/studyfit-store';

export function TaperBanner() {
  const { metrics } = useStudyFitData();
  const taper = metrics.taper;
  if (!taper) return null;
  const subject = SUBJECTS[taper.paper.subject];
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-3xl border border-brand/30 p-4 sm:p-5"
      style={{ background: 'linear-gradient(120deg, rgba(255,90,54,0.16), rgba(245,158,11,0.08) 55%, transparent)' }}
      role="status"
    >
      <div className="flex items-start gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand/20 text-brand">
          <Moon className="size-5" strokeWidth={2.25} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-brand">Exam Taper Mode</p>
          <p className="mt-1 text-[15px] font-semibold text-ink">
            {taper.paper.kind === 'mock' ? 'Mock · ' : ''}
            {subject.short} {taper.paper.paperCode} in <Countdown target={taper.startsAt} compact />
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            Heavy timed papers are swapped for light active recall. Sleep is today’s PR: aim for 8h+ and pack your kit tonight.
          </p>
        </div>
      </div>
    </motion.div>
  );
}

export function RecoveryBanner() {
  const { data, metrics } = useStudyFitData();
  if (!metrics.todayStats.recoveryMode) return null;
  const log = metrics.wellnessToday;
  const reasons: string[] = [];
  if (log?.sleepHours != null && log.sleepHours < 6) reasons.push(`${log.sleepHours}h sleep`);
  if (log?.stress != null && log.stress >= 4) reasons.push(`stress ${log.stress}/5`);
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-3xl border border-wellness/30 p-4 sm:p-5"
      style={{ background: 'linear-gradient(120deg, rgba(245,158,11,0.14), rgba(245,158,11,0.04) 60%, transparent)' }}
      role="status"
    >
      <div className="flex items-start gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-wellness/20 text-wellness">
          <BedDouble className="size-5" strokeWidth={2.25} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-wellness">Recovery mode</p>
          <p className="mt-1 text-[15px] font-semibold tabular-nums text-ink">
            Focus target {data.profile.dailyFocusGoal} → {metrics.todayStats.focusGoal} min today
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            You logged {reasons.join(' and ')}. StudyFit is prioritising lighter Warm-Ups over Match Sims. Rest is part of the plan.
          </p>
        </div>
      </div>
    </motion.div>
  );
}
