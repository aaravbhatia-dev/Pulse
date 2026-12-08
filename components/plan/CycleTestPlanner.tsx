'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Coffee, NotebookPen, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { INTENSITY_COLOR, INTENSITY_ICON } from '@/components/today/TrainingQueue';
import { useQuestionsEnabled, useTraining } from '@/components/training/useTraining';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Countdown } from '@/components/ui/Countdown';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProgressBar } from '@/components/ui/Progress';
import { SubjectBadge } from '@/components/ui/SubjectBadge';
import { MODES } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { addDays, dayStart, diffDays, formatDayMonth, formatLongDate, formatWeekday, rangeDays } from '@/lib/dates';
import { topicsReadiness } from '@/lib/metrics';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import type { CycleTest, CycleTestTask } from '@/lib/types';
import { CycleTestBuilder } from './CycleTestBuilder';

function TaskRow({ task, isToday }: { task: CycleTestTask; isToday: boolean }) {
  const { actions } = useStudyFitData();
  const { startTopic } = useTraining();
  const questions = useQuestionsEnabled();
  const Icon = INTENSITY_ICON[task.intensity];
  return (
    <li className="flex items-center gap-3 py-2">
      <motion.button
        type="button"
        whileTap={{ scale: 0.85 }}
        onClick={() => actions.toggleTask(task.id)}
        aria-pressed={task.completed}
        aria-label={task.completed ? `Mark "${task.title}" not done` : `Mark "${task.title}" done`}
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full border transition-colors',
          task.completed ? 'border-mastery bg-mastery text-white' : 'border-hairline-strong hover:border-mastery',
        )}
      >
        {task.completed ? <Check className="size-3.5" strokeWidth={3} /> : null}
      </motion.button>
      <span className="grid size-7 shrink-0 place-items-center rounded-lg" style={{ backgroundColor: `${INTENSITY_COLOR[task.intensity]}1F`, color: INTENSITY_COLOR[task.intensity] }}>
        <Icon className="size-3.5" strokeWidth={2.4} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-[13px] font-medium text-ink', task.completed && 'text-muted line-through decoration-faint')}>{task.title}</p>
        <p className="text-[11px] tabular-nums text-faint">
          {MODES[task.intensity].label} · {task.minutes} min
        </p>
      </div>
      {isToday && !task.completed ? (
        <Button
          size="sm"
          variant="brand"
          icon={Play}
          aria-label={`Start ${task.title}`}
          onClick={() =>
            void startTopic({
              subject: task.subject,
              topicId: task.topicId,
              intensity: task.intensity,
              minutes: task.minutes,
              taskId: task.id,
              title: task.title.replace(/^[^:]+:\s*/, ''),
              questions,
            })
          }
        >
          Start
        </Button>
      ) : null}
    </li>
  );
}

function TestCard({ test, defaultOpen }: { test: CycleTest; defaultOpen: boolean }) {
  const { data, metrics, actions } = useStudyFitData();
  const [open, setOpen] = useState(defaultOpen);
  const [showPast, setShowPast] = useState(false);
  const tasks = useMemo(() => data.tasks.filter((t) => t.cycleTestId === test.id), [data.tasks, test.id]);
  const done = tasks.filter((t) => t.completed).length;
  const minutesLeft = tasks.filter((t) => !t.completed).reduce((s, t) => s + t.minutes, 0);
  const readiness = topicsReadiness(test.topicIds, data.mastery);
  const at = dayStart(test.testDate);
  at.setHours(8, 30, 0, 0);
  const past = diffDays(test.testDate, metrics.today) < 0;
  const firstDay = tasks.reduce((min, t) => (t.date < min ? t.date : min), metrics.today);
  const days = rangeDays(firstDay < metrics.today ? firstDay : metrics.today, test.testDate);
  const visibleDays = showPast ? days : days.filter((d) => d >= metrics.today);
  const hiddenPast = days.length - visibleDays.length;
  const missed = tasks.filter((t) => !t.completed && t.date < metrics.today).length;

  return (
    <Card className="p-0 sm:p-0">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-start gap-4 p-5 text-left sm:p-6" aria-expanded={open}>
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-focus/15 text-focus">
          <NotebookPen className="size-5" strokeWidth={2.25} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {test.subjects.map((s) => (
              <SubjectBadge key={s} subject={s} />
            ))}
            <span className="text-[12px] text-muted">{formatLongDate(test.testDate)}</span>
          </div>
          <h3 className="mt-1.5 text-[17px] font-semibold text-ink">{test.name}</h3>
          <div className="mt-3 grid grid-cols-3 gap-3 text-[12px]">
            <div>
              <p className="text-faint">Countdown</p>
              {past ? <p className="font-semibold text-muted">Done</p> : <Countdown target={at} compact className="text-[15px] font-semibold text-ink" />}
            </div>
            <div>
              <p className="text-faint">Plan</p>
              <p className="text-[15px] font-semibold tabular-nums text-ink">
                {done}/{tasks.length}
              </p>
            </div>
            <div>
              <p className="text-faint">Readiness</p>
              <p className="text-[15px] font-semibold tabular-nums text-ink">{readiness}%</p>
            </div>
          </div>
          <ProgressBar value={tasks.length ? done / tasks.length : 0} color="#3B82F6" className="mt-3" height={4} label="Plan progress" />
        </div>
        <ChevronDown className={cn('mt-1 size-5 shrink-0 text-faint transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 32 }}
            className="overflow-hidden"
          >
            <div className="border-t border-hairline px-5 pb-5 pt-3 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <p className="text-[12px] tabular-nums text-muted">
                  {Math.round(minutesLeft / 6) / 10}h left · {test.dailyMinutes} min/day
                  {missed > 0 ? ` · ${missed} missed` : ''}
                </p>
                <div className="flex gap-1">
                  {!past ? (
                    <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => actions.rebalanceCycleTest(test.id)}>
                      Rebalance
                    </Button>
                  ) : null}
                  <ConfirmButton label="Delete" icon={Trash2} onConfirm={() => actions.deleteCycleTest(test.id)} />
                </div>
              </div>
              {hiddenPast > 0 ? (
                <button type="button" onClick={() => setShowPast(true)} className="mb-1 text-[12px] font-medium text-focus hover:underline">
                  Show {hiddenPast} earlier day{hiddenPast === 1 ? '' : 's'}
                </button>
              ) : null}
              <ol className="space-y-3">
                {visibleDays.map((day) => {
                  const dayTasks = tasks.filter((t) => t.date === day).sort((a, b) => a.order - b.order);
                  const isToday = day === metrics.today;
                  const isTest = day === test.testDate;
                  const isRest = test.restDates.includes(day);
                  return (
                    <li key={day} className={cn('rounded-2xl border p-3', isToday ? 'border-focus/40 bg-focus/[0.06]' : 'border-hairline')}>
                      <div className="flex items-center justify-between">
                        <p className="text-[13px] font-semibold text-ink">
                          {isToday ? 'Today' : day === addDays(metrics.today, 1) ? 'Tomorrow' : formatWeekday(day)}
                          <span className="ml-2 text-[12px] font-normal tabular-nums text-faint">{formatDayMonth(day)}</span>
                        </p>
                        <span className="text-[11px] tabular-nums text-muted">
                          {isTest ? 'Test day' : isRest ? 'Rest' : `${dayTasks.reduce((s, t) => s + t.minutes, 0)} min`}
                        </span>
                      </div>
                      {isTest ? (
                        <p className="mt-1.5 text-[13px] text-muted">Good luck. Light breakfast, read every command word twice.</p>
                      ) : isRest ? (
                        <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-muted">
                          <Coffee className="size-3.5 text-wellness" aria-hidden /> Rest day. Recovery locks in what you learned.
                        </p>
                      ) : dayTasks.length === 0 ? (
                        <p className="mt-1.5 text-[13px] text-faint">Nothing scheduled.</p>
                      ) : (
                        <ul className="divide-y divide-hairline">
                          {dayTasks.map((task) => (
                            <TaskRow key={task.id} task={task} isToday={isToday || (!task.completed && day < metrics.today && day >= addDays(metrics.today, -3))} />
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </Card>
  );
}

export function CycleTestPlanner() {
  const { data, metrics } = useStudyFitData();
  const [builderOpen, setBuilderOpen] = useState(false);
  const upcoming = data.cycleTests.filter((t) => t.testDate >= metrics.today).sort((a, b) => a.testDate.localeCompare(b.testDate));
  const past = data.cycleTests.filter((t) => t.testDate < metrics.today).sort((a, b) => b.testDate.localeCompare(a.testDate));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          <span className="font-semibold tabular-nums text-ink">{upcoming.length}</span> active plan{upcoming.length === 1 ? '' : 's'}
        </p>
        <Button variant="primary" icon={Plus} onClick={() => setBuilderOpen(true)}>
          New Cycle Test
        </Button>
      </div>
      {upcoming.length === 0 ? (
        <EmptyState
          icon={NotebookPen}
          title="No cycle tests planned"
          body="Add your next school test and StudyFit will build a spaced-repetition plan that lands you on test day rested and ready."
          action={
            <Button variant="brand" icon={Plus} onClick={() => setBuilderOpen(true)}>
              New Cycle Test
            </Button>
          }
        />
      ) : (
        upcoming.map((test, index) => <TestCard key={test.id} test={test} defaultOpen={index === 0} />)
      )}
      {past.length > 0 ? (
        <div className="pt-2">
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-faint">Past tests</p>
          <div className="space-y-3">
            {past.map((test) => (
              <TestCard key={test.id} test={test} defaultOpen={false} />
            ))}
          </div>
        </div>
      ) : null}
      <CycleTestBuilder open={builderOpen} onClose={() => setBuilderOpen(false)} />
    </div>
  );
}
