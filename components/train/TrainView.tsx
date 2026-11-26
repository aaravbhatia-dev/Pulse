'use client';

import { motion } from 'framer-motion';
import { History, Lock, Moon, NotebookPen, Play, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Chip, RagPill } from '@/components/ui/Chip';
import { Field, Select } from '@/components/ui/Field';
import { ProgressBar } from '@/components/ui/Progress';
import { Sheet } from '@/components/ui/Sheet';
import { Slider } from '@/components/ui/Slider';
import { SubjectDot } from '@/components/ui/SubjectBadge';
import { INTENSITY_COLOR, INTENSITY_ICON } from '@/components/today/TrainingQueue';
import { INTENSITY_ORDER, MODES, XP_FOCUS_LOCK_BONUS } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/dates';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { CHAPTERS, isSubjectCode, SUBJECTS, subjectTopics, topicLabel } from '@/lib/syllabus';
import type { Intensity, SubjectCode, TopicMastery } from '@/lib/types';
import { Soundboard } from './Soundboard';

function defaultTopic(subject: SubjectCode, mastery: Record<string, TopicMastery>): string {
  const topics = subjectTopics(subject);
  const weak = topics.find((t) => mastery[t.id]?.rag === 'red') ?? topics.find((t) => mastery[t.id]?.rag === 'amber');
  return (weak ?? topics[0]).id;
}

function TopicSelect({ subject, value, onChange, allowMixed }: { subject: SubjectCode; value: string; onChange: (v: string) => void; allowMixed: boolean }) {
  const { data } = useStudyFitData();
  return (
    <Select value={value} onChange={(event) => onChange(event.target.value)} aria-label="Sub-topic">
      {allowMixed ? <option value="">Mixed topics · full paper</option> : null}
      {CHAPTERS[subject].map((chapter) => (
        <optgroup key={chapter.id} label={`${chapter.number}. ${chapter.title}`}>
          {chapter.topics.map((topic) => {
            const rag = data.mastery[topic.id]?.rag;
            return (
              <option key={topic.id} value={topic.id}>
                {topic.number} {topic.title}
                {rag ? ` · ${rag === 'red' ? 'Red' : rag === 'amber' ? 'Amber' : 'Green'}` : ''}
              </option>
            );
          })}
        </optgroup>
      ))}
    </Select>
  );
}

function LogSessionSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, actions } = useStudyFitData();
  const subjects = data.profile.subjects;
  const [subject, setSubject] = useState<SubjectCode>(subjects[0] ?? '0580');
  const [topicId, setTopicId] = useState(() => defaultTopic(subjects[0] ?? '0580', data.mastery));
  const [intensity, setIntensity] = useState<Intensity>('drill');
  const [minutes, setMinutes] = useState(45);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Log an offline session"
      description="Studied without the timer? Log it and debrief so your rings stay honest."
      footer={
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            onClose();
            actions.logManualSession({ subject, topicId: topicId || null, intensity, minutes });
          }}
        >
          Continue to debrief
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Subject">
          <div className="flex flex-wrap gap-2">
            {subjects.map((code) => (
              <Chip key={code} selected={code === subject} color={SUBJECTS[code].color} onClick={() => { setSubject(code); setTopicId(defaultTopic(code, data.mastery)); }}>
                {SUBJECTS[code].short}
              </Chip>
            ))}
          </div>
        </Field>
        <Field label="Topic">
          <TopicSelect subject={subject} value={topicId} onChange={setTopicId} allowMixed />
        </Field>
        <Field label="Session type">
          <div className="flex flex-wrap gap-2">
            {INTENSITY_ORDER.map((mode) => (
              <Chip key={mode} selected={mode === intensity} color={INTENSITY_COLOR[mode]} onClick={() => setIntensity(mode)}>
                {MODES[mode].label}
              </Chip>
            ))}
          </div>
        </Field>
        <Field label={<span className="tabular-nums">Minutes studied · {minutes}</span>}>
          <Slider value={minutes} min={5} max={240} step={5} onChange={setMinutes} ariaLabel="Minutes studied" />
        </Field>
      </div>
    </Sheet>
  );
}

export function TrainView() {
  const { data, metrics, actions } = useStudyFitData();
  const subjects = data.profile.subjects.length > 0 ? data.profile.subjects : (['0580'] as SubjectCode[]);
  const [intensity, setIntensity] = useState<Intensity>('warmup');
  const [subject, setSubject] = useState<SubjectCode>(subjects[0]);
  const [topicId, setTopicId] = useState<string>(() => defaultTopic(subjects[0], data.mastery));
  const [logOpen, setLogOpen] = useState(false);
  // Focus Lock defaults on for Drill Sets and Match Sims; students can switch it either way.
  const [focusLock, setFocusLock] = useState(false);

  // PWA shortcuts: /train?mode=warmup|drill|match&subject=0625
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    if (mode === 'warmup' || mode === 'drill' || mode === 'match') setIntensity(mode);
    const code = params.get('subject');
    if (isSubjectCode(code) && subjects.includes(code)) {
      setSubject(code);
      setTopicId(defaultTopic(code, data.mastery));
    }
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (intensity === 'match') setTopicId('');
    else if (!topicId) setTopicId(defaultTopic(subject, data.mastery));
    setFocusLock(intensity !== 'warmup');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intensity]);

  const recovery = metrics.todayStats.recoveryMode;
  const taper = metrics.taper;
  const taperClash = taper && taper.paper.subject === subject && intensity !== 'warmup';
  const recentSessions = useMemo(() => [...data.sessions].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, 6), [data.sessions]);
  const records = metrics.records;

  const start = () =>
    actions.startSession({
      subject,
      topicId: topicId || null,
      intensity,
      minutes: MODES[intensity].minutes,
      title: topicId ? topicLabel(topicId) : `${SUBJECTS[subject].short} full paper`,
      focusLock,
    });

  return (
    <>
      <PageHeader eyebrow="Distraction-free focus" title="Train" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <Card>
            <CardHeader eyebrow="Step 1" title="Pick your workout" />
            <div className="grid gap-2.5 sm:grid-cols-3">
              {INTENSITY_ORDER.map((mode) => {
                const Icon = INTENSITY_ICON[mode];
                const color = INTENSITY_COLOR[mode];
                const selected = mode === intensity;
                return (
                  <motion.button
                    key={mode}
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setIntensity(mode)}
                    aria-pressed={selected}
                    className={cn(
                      'relative overflow-hidden rounded-2xl border p-4 text-left transition-colors',
                      selected ? 'border-transparent' : 'border-hairline bg-fill hover:bg-ink/[0.05]',
                    )}
                    style={selected ? { backgroundColor: `${color}1A`, boxShadow: `inset 0 0 0 1.5px ${color}` } : undefined}
                  >
                    <span className="grid size-9 place-items-center rounded-xl" style={{ backgroundColor: `${color}26`, color }}>
                      <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />
                    </span>
                    <p className="mt-3 text-[15px] font-semibold text-ink">{MODES[mode].label}</p>
                    <p className="text-[24px] font-semibold leading-tight tabular-nums text-ink">
                      {MODES[mode].minutes}
                      <span className="ml-0.5 text-sm font-medium text-muted">min</span>
                    </p>
                    <p className="mt-1 text-[12px] leading-snug text-muted">{MODES[mode].blurb}</p>
                  </motion.button>
                );
              })}
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">{MODES[intensity].detail}</p>

            {recovery && intensity === 'match' ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-wellness/30 bg-wellness/[0.08] p-3.5 text-[13px] text-ink">
                <Moon className="size-4 shrink-0 text-wellness" aria-hidden />
                <span className="min-w-0 flex-1">Recovery mode is on today. A Warm-Up will do more for you than a 90-minute Match Sim.</span>
                <Button variant="secondary" size="sm" onClick={() => setIntensity('warmup')}>
                  Switch to Warm-Up
                </Button>
              </div>
            ) : null}
            {taperClash ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-brand/30 bg-brand/[0.08] p-3.5 text-[13px] text-ink">
                <Moon className="size-4 shrink-0 text-brand" aria-hidden />
                <span className="min-w-0 flex-1">Exam Taper Mode: {SUBJECTS[subject].short} is within 72 hours. Keep it light with active recall.</span>
                <Button variant="secondary" size="sm" onClick={() => setIntensity('warmup')}>
                  Go light
                </Button>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader eyebrow="Step 2" title="Subject & sub-topic" />
            <div className="-mx-1 flex flex-wrap gap-2 px-1">
              {subjects.map((code) => (
                <Chip
                  key={code}
                  selected={code === subject}
                  color={SUBJECTS[code].color}
                  onClick={() => {
                    setSubject(code);
                    setTopicId(intensity === 'match' ? '' : defaultTopic(code, data.mastery));
                  }}
                >
                  {SUBJECTS[code].short} <span className="tabular-nums text-faint">{code}</span>
                </Chip>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <TopicSelect subject={subject} value={topicId} onChange={setTopicId} allowMixed={intensity !== 'warmup'} />
              </div>
              {topicId ? <RagPill rag={data.mastery[topicId]?.rag ?? null} /> : null}
            </div>
            <div className="mt-5 flex items-start gap-3 rounded-2xl border border-hairline bg-fill p-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
                <Lock className="size-[18px]" strokeWidth={2.25} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p id="focus-lock-label" className="text-[14px] font-semibold text-ink">
                  Focus Lock <span className="ml-1 whitespace-nowrap text-[12px] font-semibold text-mastery">+{XP_FOCUS_LOCK_BONUS} XP if unbroken</span>
                </p>
                <p id="focus-lock-hint" className="mt-0.5 text-[12px] leading-snug text-muted">
                  Goes fullscreen, keeps your screen awake and flags it if you leave StudyFit. Quitting takes a 3-second hold.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={focusLock}
                aria-labelledby="focus-lock-label"
                aria-describedby="focus-lock-hint"
                onClick={() => setFocusLock((value) => !value)}
                className={cn('relative mt-1 h-6 w-11 shrink-0 rounded-full transition-colors', focusLock ? 'bg-brand' : 'bg-ink/15')}
              >
                <motion.span
                  layout
                  transition={{ type: 'spring', stiffness: 600, damping: 34 }}
                  className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow', focusLock ? 'right-0.5' : 'left-0.5')}
                />
              </button>
            </div>
            <Button variant="brand" size="lg" icon={focusLock ? Lock : Play} className="mt-4 w-full" onClick={start}>
              Start {MODES[intensity].label} · {MODES[intensity].minutes} min{focusLock ? ' · Locked' : ''}
            </Button>
            <button type="button" onClick={() => setLogOpen(true)} className="mt-3 flex w-full items-center justify-center gap-1.5 text-[13px] font-medium text-muted transition hover:text-ink">
              <NotebookPen className="size-3.5" aria-hidden /> Studied offline? Log a session
            </button>
          </Card>
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-5">
          <Soundboard />

          <Card>
            <CardHeader icon={Trophy} iconColor="#10B981" eyebrow="Past-paper personal records" title="PR Board" />
            {Object.keys(records).length === 0 ? (
              <p className="text-sm text-muted">Log a past-paper score in your next debrief to set your first PR.</p>
            ) : (
              <ul className="space-y-3">
                {subjects
                  .filter((code) => records[code])
                  .map((code) => {
                    const record = records[code]!;
                    return (
                      <li key={code}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="flex items-center gap-2 text-ink">
                            <SubjectDot subject={code} />
                            {SUBJECTS[code].short} <span className="tabular-nums text-faint">{code}</span>
                          </span>
                          <span className="tabular-nums text-muted">
                            last {record.last}% · <span className="font-semibold text-ink">{record.best}%</span>
                          </span>
                        </div>
                        <ProgressBar value={record.best / 100} color="#10B981" className="mt-2" height={4} label={`${SUBJECTS[code].short} PR`} />
                      </li>
                    );
                  })}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader icon={History} iconColor="#A1A1AA" eyebrow="Latest training" title="Recent sessions" />
            {recentSessions.length === 0 ? (
              <p className="text-sm text-muted">Your sessions will appear here.</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {recentSessions.map((session) => (
                  <li key={session.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <SubjectDot subject={session.subject} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-ink">{topicLabel(session.topicId)}</p>
                      <p className="text-[12px] tabular-nums text-muted">
                        {MODES[session.intensity].label} · {session.actualMinutes}m · {timeAgo(session.endedAt, metrics.now)}
                        {session.paperScore != null ? ` · ${session.paperScore}%` : ''}
                      </p>
                    </div>
                    <RagPill rag={session.confidence} size="sm" label={session.confidence ? undefined : 'No debrief'} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <LogSessionSheet open={logOpen} onClose={() => setLogOpen(false)} />
    </>
  );
}
