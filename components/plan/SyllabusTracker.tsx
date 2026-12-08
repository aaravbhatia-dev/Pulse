'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CircleAlert, BookOpen, ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Chip, RagPill } from '@/components/ui/Chip';
import { RagBar } from '@/components/ui/Progress';
import { EmptyState } from '@/components/ui/EmptyState';
import { TopicSummarySheet } from '@/components/progress/TopicSummarySheet';
import { MARK_LOSS_TAGS } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { diffDays, formatDayMonth, formatWeekday } from '@/lib/dates';
import { subjectReadiness } from '@/lib/metrics';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { CHAPTERS, SUBJECTS, type Chapter } from '@/lib/syllabus';
import type { Rag, SubjectCode, TopicMastery } from '@/lib/types';

type Filter = 'all' | 'red' | 'ready';

const NEXT_RAG: Record<string, Rag> = { none: 'red', red: 'amber', amber: 'green', green: 'red' };

function counts(chapter: Chapter, mastery: Record<string, TopicMastery>) {
  let green = 0;
  let amber = 0;
  let red = 0;
  let unrated = 0;
  for (const topic of chapter.topics) {
    const rag = mastery[topic.id]?.rag;
    if (rag === 'green') green += 1;
    else if (rag === 'amber') amber += 1;
    else if (rag === 'red') red += 1;
    else unrated += 1;
  }
  return { green, amber, red, unrated };
}

function reviewLabel(next: string, today: string): string {
  const delta = diffDays(next, today);
  if (delta < 0) return `review ${-delta}d overdue`;
  if (delta === 0) return 'review due today';
  if (delta === 1) return 'next review tomorrow';
  if (delta < 7) return `next review ${formatWeekday(next)}`;
  return `next review ${formatDayMonth(next)}`;
}

function errorSummary(m: TopicMastery | undefined): string {
  if (!m) return '';
  return MARK_LOSS_TAGS.filter((t) => (m.errorTags[t.id] ?? 0) > 0)
    .map((t) => `${t.label} ×${m.errorTags[t.id]}`)
    .join(', ');
}

function ChapterAccordion({ chapter, filter, defaultOpen, onOpenTopic }: { chapter: Chapter; filter: Filter; defaultOpen: boolean; onOpenTopic: (topicId: string) => void }) {
  const { data, metrics, actions } = useStudyFitData();
  const [open, setOpen] = useState(defaultOpen);
  const c = counts(chapter, data.mastery);
  const topics = chapter.topics.filter((topic) => {
    const rag = data.mastery[topic.id]?.rag;
    if (filter === 'red') return rag === 'red';
    if (filter === 'ready') return rag === 'green';
    return true;
  });
  if (topics.length === 0) return null;
  const errors = chapter.topics.reduce((sum, t) => sum + (data.mastery[t.id]?.errorCount ?? 0), 0);

  return (
    <Card className="p-0 sm:p-0">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 p-4 text-left" aria-expanded={open}>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ink/[0.05] text-[13px] font-semibold tabular-nums text-muted">{chapter.number}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-ink">{chapter.title}</p>
          <div className="mt-2 flex items-center gap-3">
            <RagBar {...c} height={5} className="max-w-48" />
            <span className="shrink-0 text-[11px] tabular-nums text-muted">
              {c.green}/{chapter.topics.length} ready
            </span>
            {errors > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-red-500 dark:text-red-400">
                <CircleAlert className="size-3" aria-hidden /> {errors}
              </span>
            ) : null}
          </div>
        </div>
        <ChevronDown className={cn('size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.ul
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 32 }}
            className="overflow-hidden border-t border-hairline px-4"
          >
            {topics.map((topic) => {
              const m = data.mastery[topic.id];
              const summary = errorSummary(m);
              return (
                <li key={topic.id} className="flex items-center gap-3 border-b border-hairline py-2.5 last:border-b-0">
                  <span className="w-11 shrink-0 text-[12px] tabular-nums text-faint">{topic.number}</span>
                  <button type="button" onClick={() => onOpenTopic(topic.id)} className="min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-4 focus-visible:ring-focus/20" aria-label={`Open summary: ${topic.title}`}>
                    <p className="line-clamp-2 text-[13px] leading-snug text-ink underline-offset-2 hover:underline">{topic.title}</p>
                    {m ? (
                      <p className={cn('text-[11px] tabular-nums', m.nextReviewOn && m.nextReviewOn < metrics.today ? 'text-wellness' : 'text-faint')}>
                        {m.reviewCount} review{m.reviewCount === 1 ? '' : 's'}
                        {m.nextReviewOn ? ` · ${reviewLabel(m.nextReviewOn, metrics.today)}` : ''}
                      </p>
                    ) : null}
                  </button>
                  {m && m.errorCount > 0 ? (
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-red-500 dark:text-red-400"
                      title={summary}
                      aria-label={`${m.errorCount} logged errors: ${summary}`}
                    >
                      <CircleAlert className="size-3" aria-hidden /> {m.errorCount}
                    </span>
                  ) : null}
                  <RagPill rag={m?.rag ?? null} onClick={() => actions.rateTopic(topic.id, NEXT_RAG[m?.rag ?? 'none'])} />
                </li>
              );
            })}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </Card>
  );
}

export function SyllabusTracker() {
  const { data } = useStudyFitData();
  const subjects = data.profile.subjects;
  const [subject, setSubject] = useState<SubjectCode>(subjects[0] ?? '0580');
  const [filter, setFilter] = useState<Filter>('all');
  const [summaryTopic, setSummaryTopic] = useState<string | null>(null);

  const totals = useMemo(() => {
    const result = { green: 0, amber: 0, red: 0, unrated: 0 };
    for (const chapter of CHAPTERS[subject]) {
      const c = counts(chapter, data.mastery);
      result.green += c.green;
      result.amber += c.amber;
      result.red += c.red;
      result.unrated += c.unrated;
    }
    return result;
  }, [subject, data.mastery]);
  const readiness = subjectReadiness(subject, data.mastery);
  const visibleChapters = CHAPTERS[subject].filter((chapter) =>
    filter === 'all'
      ? true
      : chapter.topics.some((t) => (filter === 'red' ? data.mastery[t.id]?.rag === 'red' : data.mastery[t.id]?.rag === 'green')),
  );

  return (
    <div className="space-y-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:flex-wrap sm:px-0">
        {subjects.map((code) => (
          <Chip key={code} selected={code === subject} color={SUBJECTS[code].color} onClick={() => setSubject(code)}>
            {SUBJECTS[code].short} <span className="tabular-nums text-faint">{code}</span>
          </Chip>
        ))}
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">
              {SUBJECTS[subject].name} · {subject}
            </p>
            <p className="mt-1 text-[32px] font-semibold leading-none tabular-nums text-ink">
              {readiness}%<span className="ml-2 text-sm font-medium text-muted">syllabus ready</span>
            </p>
          </div>
          <div className="flex gap-4 text-[12px] tabular-nums text-muted">
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-rag-green" />{totals.green} ready</span>
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-rag-amber" />{totals.amber} amber</span>
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-rag-red" />{totals.red} red</span>
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-track" />{totals.unrated} unrated</span>
          </div>
        </div>
        <RagBar {...totals} height={10} className="mt-4" />
        <div className="mt-4 flex flex-wrap gap-2">
          <Chip selected={filter === 'all'} onClick={() => setFilter('all')}>All Topics</Chip>
          <Chip selected={filter === 'red'} color="#EF4444" onClick={() => setFilter('red')}>Red · Needs Work</Chip>
          <Chip selected={filter === 'ready'} color="#10B981" onClick={() => setFilter('ready')}>Exam Ready</Chip>
        </div>
        <p className="mt-3 text-[12px] text-faint">Tap a topic for its summary, or a rating pill to re-rate it. Debriefs update ratings automatically and schedule the next spaced review.</p>
      </Card>

      {visibleChapters.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={filter === 'red' ? 'No red topics' : 'No exam-ready topics yet'}
          body={filter === 'red' ? 'Nothing flagged as needing work in this subject. Keep the reviews coming.' : 'Rate topics green after confident debriefs and they will appear here.'}
          color={filter === 'red' ? '#EF4444' : '#10B981'}
        />
      ) : (
        <div className="space-y-2.5">
          {visibleChapters.map((chapter, index) => (
            <ChapterAccordion key={`${chapter.id}-${filter}`} chapter={chapter} filter={filter} defaultOpen={filter !== 'all' || index === 0} onOpenTopic={setSummaryTopic} />
          ))}
        </div>
      )}
      <TopicSummarySheet topicId={summaryTopic} onClose={() => setSummaryTopic(null)} />
    </div>
  );
}
