'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, PartyPopper, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CheckDraw, ProgressRing } from '@/components/motion/primitives';
import { useShell } from '@/components/shell/ShellContext';
import { Card } from '@/components/ui/Card';
import { DISCOVERY_KEYS, readKey, writeKey } from '@/lib/discovery';
import { DURATION, EASE_STANDARD, haptic } from '@/lib/motion';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { isFlagOn } from '@/lib/flags';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import { useSquads } from '@/lib/state/squad-store';

interface Task {
  id: string;
  title: string;
  done: boolean;
  href?: string;
  onClick?: () => void;
}

/**
 * Microsoft-style "Get started" checklist on Today: five first steps with a progress
 * ring. Rows deep-link to the feature; finishing all five retires the card.
 */
export function GetStartedCard() {
  const { data } = useStudyFitData();
  const { squads } = useSquads();
  const { openCheckIn, openNotifications } = useShell();
  const { mode, userId } = useStudyFit();
  const admin = useIsAdmin(userId, mode === 'cloud');
  const questionsOn = isFlagOn('questionBank', { admin, demo: mode === 'demo' });
  const [triedQuestions, setTriedQuestions] = useState(false);
  const [remindersSeen, setRemindersSeen] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    setHidden(readKey(DISCOVERY_KEYS.checklistHidden) === '1');
    setTriedQuestions(readKey(DISCOVERY_KEYS.questionSetDone) === '1');
    setRemindersSeen(readKey(DISCOVERY_KEYS.remindersSeen) === '1');
  }, []);

  const tasks: Task[] = [
    { id: 'session', title: 'Finish a 25-minute session', done: data.sessions.some((s) => s.actualMinutes >= 25), href: '/training' },
    { id: 'checkin', title: 'Do your daily check-in', done: Object.values(data.wellness).some((log) => Boolean(log.checkedInAt)), onClick: openCheckIn },
    questionsOn
      ? { id: 'questions', title: 'Try a Drill with questions', done: triedQuestions, href: '/training?mode=drill' }
      : { id: 'plan', title: 'Plan your next cycle test', done: data.cycleTests.length > 0, href: '/plan' },
    { id: 'squad', title: 'Join or create a squad', done: squads.length > 0, href: '/squads' },
    { id: 'reminders', title: 'Turn on reminders', done: remindersSeen, onClick: openNotifications },
  ];
  const doneCount = tasks.filter((task) => task.done).length;
  const allDone = doneCount === tasks.length;

  useEffect(() => {
    if (allDone && !hidden) haptic('success');
  }, [allDone, hidden]);

  const hide = () => {
    writeKey(DISCOVERY_KEYS.checklistHidden, '1');
    setHidden(true);
  };

  return (
    <AnimatePresence initial={false}>
      {hidden ? null : (
        <motion.div
          key="get-started"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0, marginBottom: 0 }}
          transition={{ duration: DURATION.slow, ease: EASE_STANDARD }}
        >
          <Card>
            <div className="flex items-center gap-4">
              <ProgressRing value={doneCount / tasks.length}>
                <span className="text-[12px] font-semibold tabular-nums text-ink">
                  {doneCount}/{tasks.length}
                </span>
              </ProgressRing>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-muted">Get started</p>
                <h2 className="font-display text-[19px] font-semibold text-ink">{allDone ? 'You’re all set' : 'Your first steps'}</h2>
              </div>
              <button
                type="button"
                onClick={hide}
                className="grid size-9 place-items-center rounded-full text-faint transition hover:bg-ink/[0.06] hover:text-ink"
                aria-label="Hide the Get started checklist"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            {allDone ? (
              <div className="mt-4 flex items-center gap-3 rounded-2xl bg-mastery/10 p-4 text-[14px] text-ink">
                <PartyPopper className="size-5 shrink-0 text-mastery" aria-hidden />
                <span className="min-w-0 flex-1">Every first step done. StudyFit is fully set up for you.</span>
                <button type="button" onClick={hide} className="text-[13px] font-semibold text-ink underline-offset-4 hover:underline">
                  Done
                </button>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-hairline">
                {tasks.map((task) => {
                  const content = (
                    <>
                      <CheckDraw checked={task.done} label={task.done ? `${task.title}: done` : `${task.title}: not done`} />
                      <span className={task.done ? 'flex-1 text-faint line-through decoration-hairline-strong' : 'flex-1 text-ink'}>{task.title}</span>
                      {task.done ? null : <ChevronRight className="size-4 text-faint" aria-hidden />}
                    </>
                  );
                  const rowClass = 'flex w-full items-center gap-3 py-3 text-left text-[14px] transition-opacity hover:opacity-80';
                  return (
                    <li key={task.id}>
                      {task.done ? (
                        <div className={rowClass}>{content}</div>
                      ) : task.href ? (
                        <Link href={task.href} className={rowClass}>
                          {content}
                        </Link>
                      ) : (
                        <button type="button" onClick={task.onClick} className={rowClass}>
                          {content}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
