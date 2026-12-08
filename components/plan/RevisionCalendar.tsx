'use client';

import { CalendarCheck } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useDecks } from '@/components/flashcards/useDecks';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PencilTick } from '@/components/ui/PencilTick';
import { cn } from '@/lib/cn';
import { addDays, formatDayMonth, formatWeekday, startOfWeek } from '@/lib/dates';
import { redoEntries, type RedoEntry } from '@/lib/qbank/redo';
import { listAttempts } from '@/lib/qbank/source';
import { AGENDA_COLORS, buildAgenda, type AgendaItem } from '@/lib/revisionCalendar';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import type { ISODate } from '@/lib/types';

const DAYS = 42;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Phase 8F: every due date in one place. Agenda on phones, a month grid on wider screens. */
export function RevisionCalendar() {
  const { mode } = useStudyFit();
  const { data, metrics } = useStudyFitData();
  const today = metrics.today;
  const { decks, reviews } = useDecks();
  const [redo, setRedo] = useState<RedoEntry[]>([]);
  const [selected, setSelected] = useState<ISODate>(today);

  useEffect(() => {
    let cancelled = false;
    listAttempts(mode)
      .then((attempts) => !cancelled && setRedo(redoEntries(attempts)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const flashcardDue = useMemo(() => {
    const keys = new Set((decks ?? []).flatMap((d) => d.cards.map((c) => c.key)));
    return [...reviews.values()].filter((r) => keys.has(r.cardKey)).map((r) => r.dueOn);
  }, [decks, reviews]);

  const agenda = useMemo(
    () => buildAgenda({ today, days: DAYS, exams: data.exams, cycleTests: data.cycleTests, tasks: data.tasks, mastery: data.mastery, flashcardDue, redo }),
    [today, data.exams, data.cycleTests, data.tasks, data.mastery, flashcardDue, redo],
  );

  const upcoming = [...agenda.entries()].filter(([, items]) => items.length > 0).slice(0, 14);
  const gridStart = startOfWeek(today);
  const gridDays = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const selectedItems = agenda.get(selected) ?? [];

  if (upcoming.length === 0) {
    return <EmptyState icon={CalendarCheck} color="#10B981" title="Nothing due yet" body="Plan a cycle test, add your exams or start flashcards, and every due date lands here." />;
  }

  return (
    <div className="space-y-4">
      {/* Month grid (tablet and laptop) */}
      <Card className="hidden p-4 sm:block sm:p-5">
        <div className="grid grid-cols-7 gap-1 text-center text-[12px] text-faint">
          {WEEKDAYS.map((d) => (
            <span key={d} className="pb-1">
              {d}
            </span>
          ))}
          {gridDays.map((day) => {
            const items = agenda.get(day) ?? [];
            const past = day < today;
            const isSelected = day === selected;
            const kinds = [...new Set(items.map((i) => i.kind))].slice(0, 4);
            return (
              <button
                key={day}
                type="button"
                disabled={past}
                onClick={() => setSelected(day)}
                aria-label={`${formatWeekday(day)} ${formatDayMonth(day)}: ${items.length} item${items.length === 1 ? '' : 's'}`}
                aria-pressed={isSelected}
                className={cn(
                  'flex aspect-square flex-col items-center justify-center gap-1 rounded-xl text-[14px] tabular-nums outline-none transition-colors focus-visible:ring-4 focus-visible:ring-focus/20',
                  past ? 'text-faint/40' : 'text-ink hover:bg-ink/[0.05]',
                  isSelected && 'bg-elevated ring-1 ring-hairline-strong',
                  day === today && 'font-bold',
                )}
              >
                <span>{Number(day.slice(8, 10))}</span>
                <span className="flex h-1.5 gap-0.5" aria-hidden>
                  {kinds.map((k) => (
                    <span key={k} className="size-1.5 rounded-full" style={{ backgroundColor: AGENDA_COLORS[k] }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-4 border-t border-hairline pt-4">
          <p className="mb-2 text-[13px] font-semibold text-muted">
            {selected === today ? 'Today' : `${formatWeekday(selected)} ${formatDayMonth(selected)}`}
          </p>
          {selectedItems.length === 0 ? <p className="text-[14px] text-faint">Nothing due. A good day for a Drill.</p> : <AgendaList items={selectedItems} />}
        </div>
      </Card>

      {/* Agenda (phone) */}
      <div className="space-y-4 sm:hidden">
        {upcoming.map(([day, items]) => (
          <section key={day}>
            <h3 className="mb-2 text-[13px] font-semibold text-muted">
              {day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : `${formatWeekday(day)} ${formatDayMonth(day)}`}
            </h3>
            <Card className="p-2">
              <AgendaList items={items} />
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
}

function AgendaList({ items }: { items: AgendaItem[] }) {
  return (
    <ul className="[&>*+*]:border-t [&>*+*]:border-hairline">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={item.href} className="flex items-center gap-3 rounded-xl px-2 py-2.5 outline-none hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05]">
            {item.done ? <PencilTick className="size-5 shrink-0" color={AGENDA_COLORS[item.kind]} /> : <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: AGENDA_COLORS[item.kind] }} aria-hidden />}
            <span className="min-w-0 flex-1">
              <span className={cn('block truncate text-[15px]', item.done ? 'text-muted line-through' : 'text-ink')}>{item.title}</span>
              {item.detail ? <span className="text-[12px] text-muted">{item.detail}</span> : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
