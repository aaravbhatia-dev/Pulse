'use client';

import { BookOpen, Dumbbell } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Sheet } from '@/components/ui/Sheet';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { getTopicSummary, summaryIsEmpty, type TopicSummary } from '@/lib/summaries';
import { getTopic, topicLabel } from '@/lib/syllabus';

/** Phase 8F: one topic's revision summary: key points, definitions, formulas, common mistakes. */
export function TopicSummarySheet({ topicId, onClose }: { topicId: string | null; onClose: () => void }) {
  const { mode } = useStudyFit();
  const router = useRouter();
  const [summary, setSummary] = useState<TopicSummary | null | undefined>(undefined);
  const topic = getTopic(topicId);

  useEffect(() => {
    if (!topicId) return;
    let cancelled = false;
    setSummary(undefined);
    getTopicSummary(mode, topicId)
      .then((s) => !cancelled && setSummary(s))
      .catch(() => !cancelled && setSummary(null));
    return () => {
      cancelled = true;
    };
  }, [mode, topicId]);

  const content = summary?.content;
  const drillHref = topic ? `/training?subject=${topic.subject}&topic=${encodeURIComponent(topic.id)}` : '/training';

  return (
    <Sheet
      open={topicId !== null}
      onClose={onClose}
      title={topicId ? topicLabel(topicId) : 'Summary'}
      description="StudyFit summary: check it against your textbook."
      footer={
        <Button
          variant="brand"
          size="lg"
          icon={Dumbbell}
          className="w-full"
          onClick={() => {
            onClose();
            router.push(drillHref);
          }}
        >
          Drill this topic
        </Button>
      }
    >
      {summary === undefined ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-fill" />
          ))}
        </div>
      ) : !content || summaryIsEmpty(content) ? (
        <EmptyState icon={BookOpen} color="#10B981" title="Summary coming soon" body="This topic’s summary hasn’t been written yet. Drill it, or review your own notes." />
      ) : (
        <div className="space-y-6">
          {content.keyPoints?.length ? (
            <Section title="Key points">
              <ul className="space-y-2">
                {content.keyPoints.map((point, i) => (
                  <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed text-ink">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-mastery" aria-hidden />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {content.definitions?.length ? (
            <Section title="Definitions">
              <dl className="space-y-3">
                {content.definitions.map((d, i) => (
                  <div key={i}>
                    <dt className="text-[15px] font-semibold text-ink">{d.term}</dt>
                    <dd className="mt-0.5 text-[14px] leading-relaxed text-muted">{d.meaning}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          ) : null}
          {content.formulas?.length ? (
            <Section title="Formulas">
              <ul className="grid gap-2 sm:grid-cols-2">
                {content.formulas.map((f, i) => (
                  <li key={i} className="motif-scoreboard-chip px-4 pb-3 pt-4" style={{ ['--chip-color' as string]: '#3B82F6' }}>
                    <p className="text-[12px] text-muted">{f.name}</p>
                    <p className="type-score mt-1 text-[22px] text-ink">{f.formula}</p>
                    {f.units ? <p className="mt-1 text-[12px] text-faint">{f.units}</p> : null}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {content.commonMistakes?.length ? (
            <Section title="Common mistakes">
              <ul className="space-y-2">
                {content.commonMistakes.map((m, i) => (
                  <li key={i} className="rounded-2xl border border-wellness/25 bg-wellness/[0.07] px-4 py-2.5 text-[14px] leading-relaxed text-ink">
                    {m}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-[13px] font-semibold text-muted">{title}</h3>
      {children}
    </section>
  );
}
