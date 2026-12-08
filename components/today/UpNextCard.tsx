'use client';

import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, Play } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuestionsEnabled, useTraining } from '@/components/training/useTraining';
import { useDecks } from '@/components/flashcards/useDecks';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { MODES } from '@/lib/constants';
import { totalDue } from '@/lib/flashcards';
import { DURATION, EASE_STANDARD } from '@/lib/motion';
import { getBank } from '@/lib/qbank/source';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import { SUBJECTS } from '@/lib/syllabus';
import type { QueueItem } from '@/lib/types';
import { INTENSITY_COLOR, INTENSITY_ICON } from './TrainingQueue';

/** One line on why this is the best next thing to do. */
function reasonFor(item: QueueItem): string {
  if (item.adapted === 'taper') return 'Exam soon: keep it light';
  if (item.adapted === 'recovery') return 'Recovery day: an easier rep';
  switch (item.source) {
    case 'cycle':
      return item.carriedOver ? 'Carried over from your plan' : 'Next in your cycle test plan';
    case 'spaced':
      return 'Due for review';
    case 'taper':
      return 'Light recall before your exam';
    default:
      return 'Your weakest topic right now';
  }
}

/**
 * Today's single most useful session, with one big Start button. A topic with StudyFit
 * questions starts as a Drill (or Warm-Up) with those questions; any other runs the timer.
 */
export function UpNextCard() {
  const { data, metrics } = useStudyFitData();
  const { mode } = useStudyFit();
  const questions = useQuestionsEnabled();
  const { startTopic } = useTraining();
  const [starting, setStarting] = useState(false);
  const { decks, reviews } = useDecks();
  const cardsDue = decks ? totalDue(decks.filter((d) => data.profile.subjects.includes(d.subject)), reviews) : 0;
  const items = metrics.queue.items;
  const next = items.find((item) => !item.completed && !item.optional) ?? items.find((item) => !item.completed) ?? null;

  // Warm the question cache so Start feels instant.
  useEffect(() => {
    if (questions && next?.topicId) getBank(mode, next.subject).catch(() => undefined);
  }, [mode, next?.subject, next?.topicId, questions]);

  if (!next) {
    return (
      <Card className="flex flex-col justify-between">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-mastery/15 text-mastery">
            <CheckCircle2 className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-muted">Up next</p>
            <h2 className="mt-0.5 font-display text-[19px] font-semibold text-ink">You’re done for today</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">Everything planned is finished. Rest counts too.</p>
          </div>
        </div>
        <Link
          href={cardsDue > 0 ? '/training?sheet=cards' : '/training'}
          className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-hairline bg-fill text-[14px] font-medium text-ink transition hover:bg-ink/[0.07]"
        >
          {cardsDue > 0 ? `Review ${cardsDue} flashcards` : 'Train anyway'} <ArrowRight className="size-4" aria-hidden />
        </Link>
      </Card>
    );
  }

  const Icon = INTENSITY_ICON[next.intensity];
  const color = INTENSITY_COLOR[next.intensity];
  const title = next.title.replace(/^[^:]+:\s*/, '');

  const start = async () => {
    if (starting) return;
    setStarting(true);
    try {
      await startTopic({ subject: next.subject, topicId: next.topicId, intensity: next.intensity, minutes: next.minutes, taskId: next.taskId, title, questions });
    } finally {
      setStarting(false);
    }
  };

  return (
    <Card className="flex flex-col justify-between">
      <motion.div
        key={next.id}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: DURATION.slow, ease: EASE_STANDARD }}
        className="flex items-start gap-3"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl" style={{ backgroundColor: `${color}22`, color }}>
          <Icon className="size-5" strokeWidth={2.25} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted">Up next · {reasonFor(next)}</p>
          <h2 className="mt-0.5 truncate font-display text-[19px] font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-[13px] tabular-nums text-muted">
            {SUBJECTS[next.subject].short} · {MODES[next.intensity].label} · {next.minutes} min
          </p>
        </div>
      </motion.div>
      <Button data-tour="upnext-start" variant="brand" size="lg" icon={Play} className="mt-5 w-full" disabled={starting} onClick={() => void start()}>
        {starting ? 'Getting ready…' : `Start · ${next.minutes} min`}
      </Button>
    </Card>
  );
}
