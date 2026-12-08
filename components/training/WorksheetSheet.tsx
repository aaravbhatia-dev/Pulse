'use client';

import { Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/lib/cn';
import { pickWorksheet, seededRandom } from '@/lib/qbank/sets';
import type { QuestionDoc, Tier } from '@/lib/qbank/types';
import { CHAPTERS, SUBJECTS } from '@/lib/syllabus';
import type { SubjectCode } from '@/lib/types';

/** Worksheet builder: topics, length and difficulty; practise on screen or print with a mark scheme. */
const LEVELS = { any: [1, 5], easy: [1, 2], medium: [2, 4], hard: [3, 5] } as const;
type Level = keyof typeof LEVELS;

export function WorksheetSheet(props: {
  open: boolean;
  onClose: () => void;
  subject: SubjectCode;
  tier: Tier;
  bank: QuestionDoc[];
  topicIds: string[];
  onStart: (questions: QuestionDoc[], title: string, seeds: number[]) => void;
  onPrint: (query: string) => void;
}) {
  const { open, onClose, subject, tier, bank, topicIds } = props;
  const [chosen, setChosen] = useState<string[]>([]);
  const [count, setCount] = useState('10');
  const [level, setLevel] = useState<Level>('any');
  useEffect(() => {
    if (open) setChosen((current) => (current.length ? current.filter((id) => topicIds.includes(id)) : topicIds.slice(0, 3)));
  }, [open, topicIds]);
  const topics = useMemo(() => {
    const titles = new Map(CHAPTERS[subject]?.flatMap((c) => c.topics).map((t) => [t.id, `${t.number} ${t.title}`]) ?? []);
    return topicIds.map((id) => ({ id, label: titles.get(id) ?? id }));
  }, [subject, topicIds]);
  const seed = useMemo(() => 1 + Math.floor(Math.random() * 2_000_000_000), [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const build = () => {
    const random = seededRandom(seed);
    const questions = pickWorksheet(bank, { topicIds: chosen, tier, count: Number(count), difficulty: LEVELS[level], random });
    return { questions, seeds: questions.map((_, i) => seed + i * 7919) };
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Build a worksheet"
      description="Choose topics, length and difficulty. Each worksheet has fresh numbers."
      footer={
        <div className="flex gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            icon={Printer}
            disabled={chosen.length === 0}
            onClick={() => props.onPrint(new URLSearchParams({ subject, topics: chosen.join(','), count, tier, level, seed: String(seed) }).toString())}
          >
            Printable
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            disabled={chosen.length === 0}
            onClick={() => {
              const { questions, seeds } = build();
              props.onStart(questions, `Worksheet · ${SUBJECTS[subject]?.short ?? subject}`, seeds);
            }}
          >
            Practise here
          </Button>
        </div>
      }
    >
      <p className="mb-2 text-[13px] font-semibold text-ink">Topics</p>
      <div className="mb-5 flex flex-wrap gap-2">
        {topics.map((topic) => {
          const on = chosen.includes(topic.id);
          return (
            <button
              key={topic.id}
              type="button"
              aria-pressed={on}
              onClick={() => setChosen((list) => (on ? list.filter((id) => id !== topic.id) : [...list, topic.id]))}
              className={cn('rounded-full border px-3 py-1.5 text-[13px] transition', on ? 'border-ink bg-ink text-canvas' : 'border-hairline text-ink')}
            >
              {topic.label}
            </button>
          );
        })}
      </div>
      <p className="mb-2 text-[13px] font-semibold text-ink">Questions</p>
      <Segmented
        className="mb-5"
        ariaLabel="Number of questions"
        value={count}
        onChange={setCount}
        options={['5', '10', '15', '20'].map((n) => ({ value: n, label: n }))}
      />
      <p className="mb-2 text-[13px] font-semibold text-ink">Difficulty</p>
      <Segmented
        ariaLabel="Difficulty"
        value={level}
        onChange={setLevel}
        options={[
          { value: 'any', label: 'Mixed' },
          { value: 'easy', label: 'Easier' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Harder' },
        ]}
      />
    </Sheet>
  );
}

export const WORKSHEET_LEVELS = LEVELS;
export type WorksheetLevel = Level;
