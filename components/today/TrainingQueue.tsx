'use client';

import { motion } from 'framer-motion';
import { CircleCheck, Dumbbell, Flame, ListChecks, Moon, Play, Swords, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useQuestionsEnabled, useTraining } from '@/components/training/useTraining';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { SubjectBadge } from '@/components/ui/SubjectBadge';
import { MODES } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import type { Intensity, QueueItem } from '@/lib/types';

export const INTENSITY_ICON: Record<Intensity, LucideIcon> = { warmup: Flame, drill: Dumbbell, match: Swords };
export const INTENSITY_COLOR: Record<Intensity, string> = { warmup: '#F59E0B', drill: '#3B82F6', match: '#FF5A36' };

function QueueRow({ item, onStart }: { item: QueueItem; onStart: () => void }) {
  const Icon = INTENSITY_ICON[item.intensity];
  const color = INTENSITY_COLOR[item.intensity];
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        'flex items-center gap-3 rounded-2xl border border-hairline p-3 transition-colors',
        item.completed ? 'bg-transparent opacity-60' : 'bg-fill hover:bg-ink/[0.05]',
      )}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: `${color}1F`, color }}>
        <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('line-clamp-2 text-sm font-medium leading-snug text-ink', item.completed && 'line-through decoration-faint')}>{item.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
          <SubjectBadge subject={item.subject} />
          <span className="tabular-nums">
            {MODES[item.intensity].label} · {item.minutes}m
          </span>
          <span className="truncate text-faint">{item.subtitle}</span>
          {item.adapted ? (
            <span
              className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink"
              style={{ backgroundColor: item.adapted === 'taper' ? 'rgba(255,90,54,0.16)' : 'rgba(245,158,11,0.16)' }}
            >
              <Moon className="size-2.5" aria-hidden /> {item.adapted === 'taper' ? 'Taper swap' : 'Recovery swap'}
            </span>
          ) : null}
        </div>
      </div>
      {item.completed ? (
        <CircleCheck className="size-6 shrink-0 text-mastery" strokeWidth={2.25} aria-label="Completed" />
      ) : (
        <Button variant={item.optional ? 'secondary' : 'brand'} size="sm" icon={Play} onClick={onStart} aria-label={`Start ${item.title}`}>
          Start
        </Button>
      )}
    </motion.li>
  );
}

export function TrainingQueue() {
  const { metrics } = useStudyFitData();
  const { startTopic } = useTraining();
  const questions = useQuestionsEnabled();
  const { queue } = metrics;
  const open = queue.items.filter((i) => !i.completed && !i.optional);
  const optional = queue.items.filter((i) => !i.completed && i.optional);
  const done = queue.items.filter((i) => i.completed);

  const start = (item: QueueItem) =>
    void startTopic({
      subject: item.subject,
      topicId: item.topicId,
      intensity: item.intensity,
      minutes: item.minutes,
      taskId: item.taskId,
      title: item.title.replace(/^[^:]+:\s*/, ''),
      questions,
    });

  return (
    <Card>
      <CardHeader
        icon={ListChecks}
        iconColor="#FF5A36"
        eyebrow={
          <span className="tabular-nums">
            {queue.plannedMinutes} min planned · {queue.minutesDone}/{queue.goal} done
          </span>
        }
        title="Today’s Training Queue"
        action={
          <Link href="/plan" className="text-[13px] font-medium text-muted transition hover:text-ink">
            Plan →
          </Link>
        }
      />
      {queue.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-hairline-strong p-5 text-sm text-muted">
          Nothing queued. Build a Cycle Test plan or rate topics in the syllabus tracker, and StudyFit will fill this list for you.
        </p>
      ) : (
        <ul className="space-y-2">
          {open.map((item) => (
            <QueueRow key={item.id} item={item} onStart={() => start(item)} />
          ))}
          {optional.length > 0 ? (
            <li className="px-1 pb-0.5 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">
              Optional extras · beyond today’s target
            </li>
          ) : null}
          {optional.map((item) => (
            <QueueRow key={item.id} item={item} onStart={() => start(item)} />
          ))}
          {done.length > 0 ? (
            <li className="px-1 pb-0.5 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Done today</li>
          ) : null}
          {done.map((item) => (
            <QueueRow key={item.id} item={item} onStart={() => start(item)} />
          ))}
        </ul>
      )}
    </Card>
  );
}
