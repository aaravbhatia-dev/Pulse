'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, GraduationCap, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { ActivityRings, MiniRings, RING_STYLES } from '@/components/rings/ActivityRings';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { Slider } from '@/components/ui/Slider';
import { AVATAR_COLORS, FOCUS_GOAL_PRESETS, SERIES_META } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { diffDays, isSeriesOpen, nextSeriesYear, openSeriesIn, seriesWindow, seriesYearOptions, todayISO } from '@/lib/dates';
import { syllabusGoal } from '@/lib/metrics';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { CHAPTERS, SUBJECT_CODES, SUBJECTS, subjectTopics } from '@/lib/syllabus';
import type { ExamSeries, SubjectCode } from '@/lib/types';

const STEPS = ['Subjects', 'Exam series', 'Daily goal'];
const GOAL_COPY: Record<number, { title: string; body: string }> = {
  60: { title: 'Steady', body: 'Two Warm-Ups or one Drill Set. Great alongside a busy school week.' },
  90: { title: 'Balanced', body: 'The sweet spot for most students: a Drill Set plus focused recall.' },
  120: { title: 'Intense', body: 'Exam-season load. Recovery guardrails kick in if sleep slips.' },
};

export function OnboardingWizard() {
  const { data, mode, actions } = useStudyFit();
  const profile = data!.profile;
  const today = todayISO();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [name, setName] = useState(profile.displayName);
  const [color, setColor] = useState(profile.avatarColor);
  const [subjects, setSubjects] = useState<SubjectCode[]>(['0580', '0625', '0620']);
  const [series, setSeries] = useState<ExamSeries>('may_june');
  const [year, setYear] = useState(() => nextSeriesYear('may_june', today));
  const yearOptions = seriesYearOptions(today);
  const [goal, setGoal] = useState(90);
  const [busy, setBusy] = useState(false);

  const canContinue = step === 0 ? subjects.length > 0 && name.trim().length > 0 : true;
  const go = (next: number) => {
    setDirection(next > step ? 1 : -1);
    setStep(next);
  };
  const pickYear = (next: number) => {
    setYear(next);
    const open = openSeriesIn(next, series, today);
    if (open) setSeries(open);
  };
  const finish = async () => {
    setBusy(true);
    await actions.completeOnboarding({ displayName: name, avatarColor: color, subjects, examSeries: series, examYear: year, dailyFocusGoal: goal });
    setBusy(false);
  };

  return (
    <div className="min-h-dvh bg-canvas">
      {/* Phase 8C: same backdrop as Welcome, lighter (aurora + graph paper, no lanes) behind the form. */}
      <div className="pointer-events-none fixed inset-0 opacity-70" aria-hidden>
        <div className="motif-aurora" />
        <div className="motif-graph-paper" />
      </div>
      <div className="relative mx-auto flex min-h-dvh max-w-xl flex-col px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-[max(env(safe-area-inset-top),1.5rem)]">
        <header className="flex items-center gap-3">
          <MiniRings focus={0.82} syllabus={0.7} wellness={0.9} size={30} />
          <span className="type-sport text-lg text-ink">StudyFit</span>
          <span className="ml-auto text-[12px] tabular-nums text-muted">
            Step {step + 1} of {STEPS.length}
          </span>
        </header>
        <div className="mt-4 flex gap-1.5" aria-hidden>
          {STEPS.map((label, index) => (
            <div key={label} className="h-1 flex-1 overflow-hidden rounded-full bg-track">
              <motion.div className="h-full rounded-full bg-ink" initial={false} animate={{ width: index <= step ? '100%' : '0%' }} transition={{ type: 'spring', stiffness: 200, damping: 28 }} />
            </div>
          ))}
        </div>

        <div className="relative mt-8 flex-1">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.section
              key={step}
              custom={direction}
              initial={{ opacity: 0, x: 32 * direction }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -32 * direction }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            >
              {step === 0 ? (
                <>
                  <p className="text-[13px] font-medium text-brand">Welcome to StudyFit</p>
                  <h1 className="mt-1 text-[30px] font-semibold leading-tight text-ink">Study like an athlete. Peak on exam day.</h1>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">Close three rings a day: focus, syllabus reps and recovery. First, who’s training?</p>
                  <div className="mt-6 flex items-center gap-3">
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name" maxLength={40} aria-label="Your name" className="flex-1" />
                  </div>
                  <div className="mt-3 flex gap-2">
                    {AVATAR_COLORS.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setColor(swatch)}
                        aria-label={`Avatar colour ${swatch}`}
                        aria-pressed={color === swatch}
                        className="size-7 rounded-full transition-transform hover:scale-110"
                        style={{ backgroundColor: swatch, boxShadow: color === swatch ? `0 0 0 2px var(--canvas), 0 0 0 4px ${swatch}` : undefined }}
                      />
                    ))}
                  </div>
                  <h2 className="mt-8 text-[15px] font-semibold text-ink">Which Cambridge IGCSE subjects are you taking?</h2>
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    {SUBJECT_CODES.map((code) => {
                      const meta = SUBJECTS[code];
                      const selected = subjects.includes(code);
                      return (
                        <motion.button
                          key={code}
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setSubjects((current) => (current.includes(code) ? current.filter((c) => c !== code) : [...current, code]))}
                          aria-pressed={selected}
                          className={cn('relative rounded-2xl border p-3.5 text-left transition-colors', selected ? 'border-transparent bg-surface' : 'border-hairline bg-fill hover:bg-ink/[0.04]')}
                          style={selected ? { boxShadow: `inset 0 0 0 1.5px ${meta.color}` } : undefined}
                        >
                          <span className="flex items-center justify-between">
                            <span className="size-2.5 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
                            <span className={cn('grid size-5 place-items-center rounded-full border', selected ? 'border-transparent bg-ink text-canvas' : 'border-hairline-strong')}>
                              {selected ? <Check className="size-3" strokeWidth={3} /> : null}
                            </span>
                          </span>
                          <span className="mt-3 block text-[14px] font-semibold text-ink">{meta.name}</span>
                          <span className="block text-[12px] tabular-nums text-muted">
                            {code} · {CHAPTERS[code].length} chapters · {subjectTopics(code).length} topics
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </>
              ) : null}

              {step === 1 ? (
                <>
                  <p className="text-[13px] font-medium text-brand">Your target</p>
                  <h1 className="mt-1 text-[30px] font-semibold leading-tight text-ink">Which exam series?</h1>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">StudyFit counts down to it and switches on Exam Taper Mode 72 hours before each paper.</p>
                  <Segmented
                    className="mt-6"
                    ariaLabel="Exam year"
                    value={String(year)}
                    onChange={(value) => pickYear(Number(value))}
                    options={yearOptions.map((option) => ({ value: String(option), label: String(option) }))}
                  />
                  <div className="mt-3 space-y-2.5">
                    {(Object.keys(SERIES_META) as ExamSeries[]).map((key) => {
                      const meta = SERIES_META[key];
                      const open = isSeriesOpen(key, year, today);
                      const days = Math.max(0, diffDays(seriesWindow(key, year).start, today));
                      const selected = open && series === key;
                      return (
                        <motion.button
                          key={key}
                          type="button"
                          whileTap={open ? { scale: 0.98 } : undefined}
                          onClick={() => setSeries(key)}
                          disabled={!open}
                          aria-pressed={selected}
                          className={cn(
                            'flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                            selected ? 'border-transparent bg-surface' : 'border-hairline bg-fill enabled:hover:bg-ink/[0.04]',
                          )}
                          style={selected ? { boxShadow: 'inset 0 0 0 1.5px #3B82F6' } : undefined}
                        >
                          <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', selected ? 'bg-focus text-white' : 'bg-ink/[0.06] text-muted')}>
                            <GraduationCap className="size-5" aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[16px] font-semibold text-ink">
                              {meta.label} <span className="tabular-nums">{year}</span>
                            </span>
                            <span className="block text-[13px] text-muted">
                              {meta.months} · {meta.note}
                            </span>
                          </span>
                          {open ? (
                            <span className="text-right">
                              <span className="block text-lg font-semibold tabular-nums text-ink">{days.toLocaleString('en')}</span>
                              <span className="block text-[11px] text-muted">days away</span>
                            </span>
                          ) : (
                            <span className="text-right text-[12px] font-medium text-muted">Finished</span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </>
              ) : null}

              {step === 2 ? (
                <>
                  <p className="text-[13px] font-medium text-brand">Your rings</p>
                  <h1 className="mt-1 text-[30px] font-semibold leading-tight text-ink">Set your daily Focus Ring.</h1>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">
                    How many focused minutes a day? Your Syllabus ring scales with it ({syllabusGoal(goal)} topic reps), and the Wellness ring tracks sleep, stress,
                    water and breaks.
                  </p>
                  <div className="mt-6 flex justify-center">
                    <ActivityRings
                      size={150}
                      rings={[
                        { id: 'focus', value: Math.min(1, goal / 150), ...RING_STYLES.focus },
                        { id: 'syllabus', value: 0.55, ...RING_STYLES.syllabus },
                        { id: 'wellness', value: 0.8, ...RING_STYLES.wellness },
                      ]}
                    >
                      <div className="text-center">
                        <p className="text-[26px] font-semibold leading-none tabular-nums text-ink">{goal}</p>
                        <p className="text-[11px] text-muted">min / day</p>
                      </div>
                    </ActivityRings>
                  </div>
                  <div className="mt-6 grid grid-cols-3 gap-2.5">
                    {FOCUS_GOAL_PRESETS.map((preset) => {
                      const selected = goal === preset;
                      return (
                        <motion.button
                          key={preset}
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setGoal(preset)}
                          aria-pressed={selected}
                          className={cn('rounded-2xl border p-3.5 text-left transition-colors', selected ? 'border-transparent bg-surface' : 'border-hairline bg-fill hover:bg-ink/[0.04]')}
                          style={selected ? { boxShadow: 'inset 0 0 0 1.5px #3B82F6' } : undefined}
                        >
                          <span className="block text-[22px] font-semibold tabular-nums text-ink">
                            {preset}
                            <span className="text-sm font-medium text-muted">m</span>
                          </span>
                          <span className="block text-[13px] font-semibold text-ink">{GOAL_COPY[preset].title}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                  <p className="mt-3 min-h-10 text-[13px] leading-relaxed text-muted">
                    {GOAL_COPY[goal]?.body ?? 'A custom target. You can change it any time in Settings.'}
                  </p>
                  <div className="mt-2">
                    <Slider value={goal} min={30} max={240} step={15} onChange={setGoal} ariaLabel="Daily focus goal" />
                  </div>
                  {mode === 'demo' ? (
                    <p className="mt-5 flex gap-2 rounded-2xl border border-hairline bg-fill p-3.5 text-[13px] leading-relaxed text-muted">
                      <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                      Demo mode: StudyFit will pre-load 12 weeks of realistic training history, a Cycle Test plan, sample exam dates and a friend squad so you can explore
                      everything.
                    </p>
                  ) : null}
                </>
              ) : null}
            </motion.section>
          </AnimatePresence>
        </div>

        <footer className="mt-8 flex items-center gap-3">
          {step > 0 ? (
            <Button variant="ghost" icon={ArrowLeft} onClick={() => go(step - 1)}>
              Back
            </Button>
          ) : null}
          <span className="flex-1" />
          {step < STEPS.length - 1 ? (
            <Button variant="primary" size="lg" iconRight={ArrowRight} disabled={!canContinue} onClick={() => go(step + 1)}>
              Continue
            </Button>
          ) : (
            <Button variant="brand" size="lg" iconRight={ArrowRight} disabled={busy} onClick={finish}>
              Start training
            </Button>
          )}
        </footer>
      </div>
    </div>
  );
}
