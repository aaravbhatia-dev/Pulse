'use client';

import { TriangleAlert, Calculator, CalendarRange, Check, ChevronDown, Minus, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip, RagPill } from '@/components/ui/Chip';
import { Field, Input } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Slider } from '@/components/ui/Slider';
import { cn } from '@/lib/cn';
import { RAG_META } from '@/lib/constants';
import { addDays, diffDays, formatDayMonth, formatLongDate, formatWeekday, rangeDays, weekdayIndex } from '@/lib/dates';
import { estimatePortion, generateCycleTestPlan } from '@/lib/scheduler';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { CHAPTERS, SUBJECTS, type Chapter } from '@/lib/syllabus';
import type { SubjectCode } from '@/lib/types';

function ChapterPicker({
  chapter,
  selected,
  onToggleTopic,
  onToggleChapter,
}: {
  chapter: Chapter;
  selected: Set<string>;
  onToggleTopic: (id: string) => void;
  onToggleChapter: (chapter: Chapter, select: boolean) => void;
}) {
  const { data } = useStudyFitData();
  const [open, setOpen] = useState(false);
  const count = chapter.topics.filter((t) => selected.has(t.id)).length;
  const all = count === chapter.topics.length;
  const some = count > 0 && !all;
  return (
    <div className="rounded-2xl border border-hairline bg-fill">
      <div className="flex items-center gap-2 p-2.5">
        <button
          type="button"
          onClick={() => onToggleChapter(chapter, !all)}
          className={cn('grid size-6 shrink-0 place-items-center rounded-md border transition', all || some ? 'border-mastery bg-mastery text-white' : 'border-hairline-strong')}
          aria-label={`${all ? 'Deselect' : 'Select'} all of chapter ${chapter.number}`}
        >
          {all ? <Check className="size-3.5" strokeWidth={3} /> : some ? <Minus className="size-3.5" strokeWidth={3} /> : null}
        </button>
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={open}>
          <span className="truncate text-[13px] font-medium text-ink">
            <span className="tabular-nums text-faint">{chapter.number}.</span> {chapter.title}
          </span>
          <span className="ml-auto shrink-0 text-[12px] tabular-nums text-muted">
            {count}/{chapter.topics.length}
          </span>
          <ChevronDown className={cn('size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </div>
      {open ? (
        <ul className="border-t border-hairline px-2.5 py-1.5">
          {chapter.topics.map((topic) => {
            const checked = selected.has(topic.id);
            return (
              <li key={topic.id}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-ink/[0.04]">
                  <input type="checkbox" checked={checked} onChange={() => onToggleTopic(topic.id)} className="size-4 accent-[#10B981]" />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
                    <span className="tabular-nums text-faint">{topic.number}</span> {topic.title}
                  </span>
                  <RagPill rag={data.mastery[topic.id]?.rag ?? null} size="sm" />
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function CycleTestBuilder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, metrics, actions } = useStudyFitData();
  const today = metrics.today;
  const profileSubjects = data.profile.subjects.length > 0 ? data.profile.subjects : (['0580'] as SubjectCode[]);
  const [name, setName] = useState('');
  const [testDate, setTestDate] = useState(addDays(today, 10));
  const [subjects, setSubjects] = useState<SubjectCode[]>([profileSubjects[0]]);
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [dailyMinutes, setDailyMinutes] = useState(90);
  const [restDates, setRestDates] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setName('');
    setTestDate(addDays(today, 10));
    setSubjects([profileSubjects[0]]);
    setTopicIds([]);
    setDailyMinutes(90);
    setRestDates([]);
    // Reset each time the builder opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const selected = useMemo(() => new Set(topicIds), [topicIds]);
  const windowDays = useMemo(() => (diffDays(testDate, today) >= 1 ? rangeDays(today, addDays(testDate, -1)) : []), [testDate, today]);
  const validRest = useMemo(() => restDates.filter((d) => windowDays.includes(d)), [restDates, windowDays]);

  const plan = useMemo(
    () =>
      generateCycleTestPlan({
        testDate,
        topicIds,
        dailyMinutes,
        restDates: validRest,
        startDate: today,
        mastery: data.mastery,
      }),
    [testDate, topicIds, dailyMinutes, validRest, today, data.mastery],
  );

  const estimate = useMemo(
    () => estimatePortion({ testDate, topicIds, restDates: validRest, startDate: today, mastery: data.mastery }),
    [testDate, topicIds, validRest, today, data.mastery],
  );

  const suggestedName = useMemo(() => {
    const chapters = new Map<string, string>();
    for (const id of topicIds) {
      const subject = id.split('-')[0] as SubjectCode;
      const chapter = CHAPTERS[subject]?.find((c) => c.topics.some((t) => t.id === id));
      if (chapter) chapters.set(chapter.id, chapter.title);
    }
    const titles = [...chapters.values()].slice(0, 2);
    const used = data.cycleTests.map((t) => Number(/Cycle Test (\d+)/i.exec(t.name)?.[1] ?? 0));
    const n = Math.max(data.cycleTests.length, ...used) + 1;
    return titles.length > 0 ? `Cycle Test ${n}: ${titles.join(' & ')}` : `Cycle Test ${n}`;
  }, [topicIds, data.cycleTests]);

  const toggleSubject = (code: SubjectCode) => {
    if (subjects.includes(code)) {
      setSubjects(subjects.filter((c) => c !== code));
      setTopicIds((ids) => ids.filter((id) => !id.startsWith(`${code}-`)));
    } else {
      setSubjects([...subjects, code]);
    }
  };

  const toggleTopic = (id: string) => setTopicIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const toggleChapter = (chapter: Chapter, select: boolean) =>
    setTopicIds((ids) => {
      const chapterIds = chapter.topics.map((t) => t.id);
      return select ? [...new Set([...ids, ...chapterIds])] : ids.filter((id) => !chapterIds.includes(id));
    });

  const sundaysOff = windowDays.filter((d) => weekdayIndex(d) === 0);
  const allSundaysRested = sundaysOff.length > 0 && sundaysOff.every((d) => validRest.includes(d));
  const totalHours = Math.floor(plan.totalMinutes / 60);
  const totalMins = plan.totalMinutes % 60;
  const maxDay = Math.max(1, ...plan.studyDays.map((d) => plan.tasks.filter((t) => t.date === d).reduce((s, t) => s + t.minutes, 0)));

  const canCreate = topicIds.length > 0 && plan.tasks.length > 0 && subjects.length > 0;
  const countKind = (...kinds: string[]) => plan.tasks.filter((t) => kinds.includes(t.kind)).length;
  const mix = [
    { label: 'learn', count: countKind('learn'), color: '#A855F7' },
    { label: 'active recall', count: countKind('review'), color: '#F59E0B' },
    { label: 'past-paper sets', count: countKind('drill'), color: '#3B82F6' },
    { label: plan.tasks.filter((t) => t.kind === 'sim').length === 1 ? 'full past paper' : 'full past papers', count: countKind('sim'), color: '#FF5A36' },
    { label: 'recap', count: countKind('recap'), color: '#10B981' },
  ];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="lg"
      title="New Cycle Test"
      description="StudyFit spaces active recall, topical past papers and full timed papers across the days you have, then adds a recap."
      footer={
        <Button
          variant="brand"
          className="w-full"
          icon={Sparkles}
          disabled={!canCreate}
          onClick={() => {
            actions.createCycleTest({
              name: name.trim() || suggestedName,
              testDate,
              subjects: subjects.filter((s) => topicIds.some((id) => id.startsWith(`${s}-`))),
              topicIds,
              dailyMinutes,
              restDates: validRest,
            });
            onClose();
          }}
        >
          Generate plan · {plan.tasks.length} sessions
        </Button>
      }
    >
      <div className="space-y-5">
        <Field label="Test name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={suggestedName} maxLength={120} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Test date">
            <Input type="date" value={testDate} min={addDays(today, 1)} onChange={(e) => e.target.value && setTestDate(e.target.value)} />
          </Field>
          <Field label={<span className="tabular-nums">Daily study · {dailyMinutes} min</span>}>
            <div className="flex h-11 items-center">
              <Slider value={dailyMinutes} min={30} max={240} step={15} onChange={setDailyMinutes} accent="#3B82F6" ariaLabel="Daily available study minutes" />
            </div>
          </Field>
        </div>

        <Field label="Subjects">
          <div className="flex flex-wrap gap-2">
            {profileSubjects.map((code) => (
              <Chip key={code} selected={subjects.includes(code)} color={SUBJECTS[code].color} onClick={() => toggleSubject(code)}>
                {SUBJECTS[code].short}
              </Chip>
            ))}
          </div>
        </Field>

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-muted">
            Covered topics <span className="tabular-nums text-faint">· {topicIds.length} selected</span>
          </p>
          <div className="space-y-4">
            {subjects.map((code) => (
              <div key={code}>
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-faint">
                  {SUBJECTS[code].name} {code}
                </p>
                <div className="space-y-2">
                  {CHAPTERS[code].map((chapter) => (
                    <ChapterPicker key={chapter.id} chapter={chapter} selected={selected} onToggleTopic={toggleTopic} onToggleChapter={toggleChapter} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-[13px] font-medium text-muted">Rest days</p>
            {sundaysOff.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setRestDates((current) =>
                    allSundaysRested ? current.filter((d) => !sundaysOff.includes(d)) : [...new Set([...current, ...sundaysOff])],
                  )
                }
                className="text-[12px] font-medium text-focus hover:underline"
              >
                {allSundaysRested ? 'Clear Sundays' : 'Sundays off'}
              </button>
            ) : null}
          </div>
          {windowDays.length === 0 ? (
            <p className="text-[13px] text-faint">Pick a test date at least a day away.</p>
          ) : (
            <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-1 no-scrollbar sm:-mx-6 sm:px-6">
              {windowDays.slice(0, 42).map((day) => {
                const rest = validRest.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setRestDates((current) => (current.includes(day) ? current.filter((d) => d !== day) : [...current, day]))}
                    aria-pressed={rest}
                    className={cn(
                      'flex w-12 shrink-0 flex-col items-center rounded-xl border py-2 transition-colors',
                      rest ? 'border-wellness/50 bg-wellness/15' : 'border-hairline bg-fill hover:bg-ink/[0.05]',
                    )}
                  >
                    <span className="text-[10px] font-medium uppercase text-faint">{formatWeekday(day)}</span>
                    <span className="text-[15px] font-semibold tabular-nums text-ink">{Number(day.slice(8))}</span>
                    <span className={cn('text-[9px] font-semibold uppercase', rest ? 'text-wellness' : 'text-transparent')}>Rest</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <section className="rounded-2xl border border-hairline bg-fill p-4" aria-labelledby="portion-estimator-title">
          <div id="portion-estimator-title" className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Calculator className="size-4 text-mastery" aria-hidden /> Portion estimator
          </div>
          {estimate.topicCount === 0 ? (
            <p className="mt-2 text-[13px] text-muted">Select topics and StudyFit works out how much daily time this portion needs, based on your Red, Amber and Green ratings.</p>
          ) : estimate.studyDays === 0 ? (
            <p className="mt-2 text-[13px] text-muted">No study days left before the test. Move the test date or remove a rest day.</p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(['red', 'amber', 'green'] as const).map((rag) =>
                  estimate.counts[rag] > 0 ? (
                    <span key={rag} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums text-ink" style={{ backgroundColor: `${RAG_META[rag].color}22` }}>
                      <span className="size-2 rounded-full" style={{ backgroundColor: RAG_META[rag].color }} aria-hidden />
                      {estimate.counts[rag]} {RAG_META[rag].short}
                    </span>
                  ) : null,
                )}
                {estimate.counts.unrated > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.06] px-2.5 py-1 text-[12px] font-semibold tabular-nums text-muted">
                    {estimate.counts.unrated} unrated (treated as Amber)
                  </span>
                ) : null}
              </div>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <span className="text-[28px] font-semibold leading-none tabular-nums text-ink">{estimate.perDayFull}</span>
                <span className="text-sm font-medium text-muted">min/day needed</span>
              </p>
              <p className="mt-1.5 text-[12px] leading-relaxed tabular-nums text-muted">
                {Math.floor(estimate.fullMinutes / 60)}h {String(estimate.fullMinutes % 60).padStart(2, '0')}m across {estimate.mainDays} study day
                {estimate.mainDays === 1 ? '' : 's'} plus a recap day: recall, topical past papers
                {estimate.fullPapers > 0 ? ` and ${estimate.fullPapers} full timed paper${estimate.fullPapers === 1 ? '' : 's'}` : ''}. Bare minimum:{' '}
                <span className="font-semibold text-ink">{estimate.perDayEssential} min/day</span>.
              </p>
              {estimate.overCapacity ? (
                <p className="mt-2 flex gap-2 text-[12px] text-ink">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-wellness" aria-hidden />
                  That is more than the 4-hour daily maximum. Move the test date, add study days or leave out some Green topics.
                </p>
              ) : dailyMinutes < estimate.perDayEssential ? (
                <p className="mt-2 flex gap-2 text-[12px] text-ink">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-wellness" aria-hidden />
                  At {dailyMinutes} min/day some reps will be shortened or dropped.
                </p>
              ) : null}
              {dailyMinutes !== estimate.suggestedDailyMinutes ? (
                <Button variant="tinted" tint="#059669" size="sm" className="mt-3" icon={Calculator} onClick={() => setDailyMinutes(estimate.suggestedDailyMinutes)}>
                  Use {estimate.suggestedDailyMinutes} min/day
                </Button>
              ) : (
                <p className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-mastery">
                  <Check className="size-3.5" strokeWidth={3} aria-hidden /> Daily study matches the estimate
                </p>
              )}
            </>
          )}
        </section>

        <section className="rounded-2xl border border-hairline bg-fill p-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <CalendarRange className="size-4 text-focus" aria-hidden /> Plan preview
          </div>
          {topicIds.length === 0 ? (
            <p className="mt-2 text-[13px] text-muted">Select topics to see your spaced-repetition schedule.</p>
          ) : (
            <>
              <p className="mt-2 text-[13px] tabular-nums text-muted">
                {plan.studyDays.length} study days · {plan.tasks.length} sessions · {totalHours}h {String(totalMins).padStart(2, '0')}m total
                {plan.recapDate ? ` · recap ${formatLongDate(plan.recapDate)}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {mix.map((item) =>
                  item.count > 0 ? (
                    <span key={item.label} className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.06] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-ink">
                      <span className="size-1.5 rounded-full" style={{ backgroundColor: item.color }} aria-hidden />
                      {item.count} {item.label}
                    </span>
                  ) : null,
                )}
              </div>
              <div className="mt-3 flex h-16 gap-[2px]" role="img" aria-label="Planned minutes per study day">
                {plan.studyDays.map((day) => {
                  const minutes = plan.tasks.filter((t) => t.date === day).reduce((s, t) => s + t.minutes, 0);
                  return (
                    <div key={day} className="group relative flex min-w-0 flex-1 flex-col items-center justify-end">
                      <div
                        className="w-full max-w-6 rounded-t-[4px] bg-focus"
                        style={{ height: `${Math.max(4, (minutes / maxDay) * 100)}%`, opacity: day === plan.recapDate ? 0.55 : 1 }}
                        title={`${formatDayMonth(day)}: ${minutes} min`}
                      />
                    </div>
                  );
                })}
              </div>
              {plan.warnings.length > 0 ? (
                <ul className="mt-3 space-y-1.5">
                  {plan.warnings.map((warning) => (
                    <li key={warning} className="flex gap-2 text-[12px] text-ink">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-wellness" aria-hidden /> {warning}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </section>
      </div>
    </Sheet>
  );
}
