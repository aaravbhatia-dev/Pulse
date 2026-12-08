'use client';

import { CalendarClock, GraduationCap, NotebookPen, Timer } from 'lucide-react';
import Link from 'next/link';
import { Card, CardHeader } from '@/components/ui/Card';
import { Countdown } from '@/components/ui/Countdown';
import { ProgressBar } from '@/components/ui/Progress';
import { SubjectDot } from '@/components/ui/SubjectBadge';
import { TAPER_WINDOW_HOURS } from '@/lib/constants';
import { formatClock, formatLongDate, toISODate } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { useStudyFitData } from '@/lib/state/studyfit-store';

const KIND_META = {
  cycle: { label: 'Cycle test', icon: NotebookPen, color: '#3B82F6' },
  mock: { label: 'Mock exam', icon: Timer, color: '#FF5A36' },
  official: { label: 'Cambridge', icon: GraduationCap, color: '#10B981' },
} as const;

/** Upcoming tests and papers. Today shows only the nearest (`limit={1}`). */
export function CountdownStrip({ limit }: { limit?: number } = {}) {
  const { metrics } = useStudyFitData();
  const targets = limit ? metrics.countdowns.slice(0, limit) : metrics.countdowns;

  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={CalendarClock}
        iconColor="#3B82F6"
        eyebrow="Tests & exams"
        title="Countdown"
        action={
          <Link href="/plan" className="text-[13px] font-medium text-muted transition hover:text-ink">
            Manage →
          </Link>
        }
      />
      {targets.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-hairline-strong p-5 text-sm text-muted">
          No upcoming tests. Add a Cycle Test or your Cambridge papers in Plan to start the clock.
        </p>
      ) : (
        <div className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 no-scrollbar sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          {targets.map((target, index) => {
            const meta = KIND_META[target.kind];
            const Icon = meta.icon;
            const hoursLeft = (target.at.getTime() - metrics.now.getTime()) / 3_600_000;
            const taper = target.kind !== 'cycle' && hoursLeft > 0 && hoursLeft <= TAPER_WINDOW_HOURS;
            return (
              <article
                key={target.id}
                className={cn(
                  'relative min-w-[78%] snap-start rounded-2xl border p-4 sm:min-w-[300px] lg:min-w-0',
                  taper ? 'border-brand/40 bg-brand/[0.07]' : 'border-hairline bg-fill',
                  index > 2 && 'lg:hidden',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    <Icon className="size-3.5" style={{ color: meta.color }} aria-hidden />
                    {meta.label}
                  </span>
                  {taper ? (
                    <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Taper</span>
                  ) : null}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  {target.subject ? <SubjectDot subject={target.subject} /> : null}
                  <h3 className="truncate text-[15px] font-semibold text-ink">{target.title}</h3>
                </div>
                <p className="mt-0.5 truncate text-[12px] text-muted">
                  {target.subtitle} · {formatLongDate(toISODate(target.at))}
                  {target.kind !== 'cycle' ? ` · ${formatClock(target.at)}` : ''}
                </p>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <Countdown target={target.at} className="text-[22px] font-semibold leading-none text-ink" />
                  <span className="text-[12px] tabular-nums text-muted">{target.readiness}% ready</span>
                </div>
                <ProgressBar value={target.readiness / 100} color={meta.color} className="mt-2.5" height={4} label="Syllabus readiness" />
              </article>
            );
          })}
        </div>
      )}
    </Card>
  );
}
