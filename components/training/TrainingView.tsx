'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Clock,
  FileText,
  GraduationCap,
  Hourglass,
  Layers,
  ListChecks,
  Lock,
  Moon,
  NotebookPen,
  Play,
  Printer,
  RotateCcw,
  Timer,
  Zap,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FlashcardsSheet } from '@/components/flashcards/FlashcardsSheet';
import { TopicSummarySheet } from '@/components/progress/TopicSummarySheet';
import { useDecks } from '@/components/flashcards/useDecks';
import { Skeleton } from '@/components/motion/primitives';
import { PageHeader } from '@/components/shell/PageHeader';
import { INTENSITY_COLOR } from '@/components/today/TrainingQueue';
import { Soundboard } from '@/components/train/Soundboard';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Chip } from '@/components/ui/Chip';
import { cn } from '@/lib/cn';
import { MODES, RAG_META, XP_FOCUS_LOCK_BONUS } from '@/lib/constants';
import { totalDue } from '@/lib/flashcards';
import { DURATION, EASE_STANDARD } from '@/lib/motion';
import { buildMatchSim, buildTopicDrill, buildWarmUp, coverageFor, paperTarget, poolForPaper, SYLLABUS_COVERAGE_NEEDED, topicCounts, WARM_UP_MINUTES, type MatchScope } from '@/lib/qbank/drills';
import { redoEntries, splitRedo } from '@/lib/qbank/redo';
import { subjectReference } from '@/lib/qbank/reference';
import { forTier, minutesFor, paperWeights, seededRandom } from '@/lib/qbank/sets';
import { getBank, listAttempts } from '@/lib/qbank/source';
import type { PaperStyle, QuestionAttempt, QuestionDoc, Tier } from '@/lib/qbank/types';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import { CHAPTERS, getTopic, SUBJECTS, subjectTopics, topicLabel } from '@/lib/syllabus';
import type { Intensity, SubjectCode } from '@/lib/types';
import { defaultTopic, LogSessionSheet } from './LogSessionSheet';
import { DrillPicker, Group, MinutePicker, MiniSegmented, PaperPicker, Row, splitPaperName, SwitchRow, TopicSheet } from './parts';
import { formatMinutes, readTier, recentIds, useQuestionsEnabled, useTraining, writeTier } from './useTraining';
import { WorksheetSheet } from './WorksheetSheet';

/**
 * Training: pick a subject and one of three workouts, check the details, press Start.
 *   Warm-Up   → Redo list first, then a quick auto-marked quiz (15–25 min)
 *   Drill     → one topic in the styles of the subject's papers (~45 min)
 *   Match Sim → a StudyFit mock with the real paper's timing and structure
 * A workout always means questions. Where StudyFit has none yet it says "Coming soon";
 * the plain focus timer lives under More, for studying from your own notes.
 */

const LAST_KEY = 'studyfit_training_last_v1';
const FOCUS_MINUTES = [25, 45, 60, 75, 90, 120] as const;
const STYLE_LABEL: Record<PaperStyle, string> = { mcq: 'multiple choice', theory: 'theory', practical: 'practical' };
const RAG_RANK: Record<string, number> = { red: 0, amber: 1, none: 2, green: 3 };

type ContentStatus = 'off' | 'loading' | 'error' | 'empty' | 'ready';
type SheetKind = 'drill-topic' | 'focus-topic' | 'match-topics' | 'summary-topic' | null;

interface Loaded {
  subject: SubjectCode;
  bank: QuestionDoc[];
  attempts: QuestionAttempt[];
}

function readLast(): { subject?: string; drill?: string } {
  try {
    return JSON.parse(window.localStorage.getItem(LAST_KEY) ?? '{}') as { subject?: string; drill?: string };
  } catch {
    return {};
  }
}

function writeLast(subject: SubjectCode, drill: Intensity): void {
  try {
    window.localStorage.setItem(LAST_KEY, JSON.stringify({ subject, drill }));
  } catch {
    // not remembered
  }
}

const isDrill = (value: unknown): value is Intensity => value === 'warmup' || value === 'drill' || value === 'match';
const newSeed = () => 1 + Math.floor(Math.random() * 2_000_000_000);

/** "Multiple choice, theory and practical". */
function listStyles(counts: Record<PaperStyle, number> | undefined): string {
  if (!counts) return '';
  const styles = (Object.keys(STYLE_LABEL) as PaperStyle[]).filter((style) => counts[style] > 0).map((style) => STYLE_LABEL[style]);
  const text = styles.length > 1 ? `${styles.slice(0, -1).join(', ')} and ${styles[styles.length - 1]}` : styles[0] ?? '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function thresholdSeries(source: string | undefined): string | null {
  return source?.match(/(February\/March|March|June|November) \d{4}/)?.[0] ?? null;
}

export function TrainingView() {
  const { data, metrics } = useStudyFitData();
  const { mode, pendingResume } = useStudyFit();
  const router = useRouter();
  const enabled = useQuestionsEnabled();
  const { startQuestions, startFocus } = useTraining();
  const subjects = data.profile.subjects.length > 0 ? data.profile.subjects : (['0580'] as SubjectCode[]);

  // Deep links win (weak spots, Up Next, Home Screen shortcuts), then the last choice on this device.
  const [initial] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const last = readLast();
    const fromUrl = params.get('subject');
    const subject = subjects.find((s) => s === fromUrl) ?? subjects.find((s) => s === last.subject) ?? subjects[0];
    const topic = params.get('topic');
    const urlTopic = topic && getTopic(topic)?.subject === subject ? topic : null;
    const urlMode = params.get('mode');
    const drill: Intensity = isDrill(urlMode) ? urlMode : urlTopic ? 'drill' : isDrill(last.drill) ? last.drill : 'warmup';
    return { subject, drill, topic: urlTopic, paper: params.get('paper') };
  });

  const [subject, setSubject] = useState<SubjectCode>(initial.subject);
  const [drill, setDrill] = useState<Intensity>(initial.drill);
  const [tier, setTier] = useState<Tier>(() => readTier());
  const [focusLock, setFocusLock] = useState(initial.drill !== 'warmup');
  const [drillTopic, setDrillTopic] = useState<string | null>(initial.topic);
  const [focusTopic, setFocusTopic] = useState<string>(() => initial.topic ?? defaultTopic(initial.subject, data.mastery));
  const [paperCode, setPaperCode] = useState<string | null>(initial.paper);
  const [scope, setScope] = useState<'syllabus' | 'topics' | null>(null);
  const [matchTopics, setMatchTopics] = useState<string[] | null>(null);
  const [focusMinutes, setFocusMinutes] = useState<number>(45);
  const [seed, setSeed] = useState(newSeed);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [worksheetOpen, setWorksheetOpen] = useState(false);
  const [summaryTopic, setSummaryTopic] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(() => new URLSearchParams(window.location.search).get('sheet') === 'cards');
  const { decks: allDecks, reviews: cardReviews } = useDecks();
  const cardsDue = useMemo(() => (allDecks ? totalDue(allDecks.filter((d) => subjects.includes(d.subject)), cardReviews) : 0), [allDecks, cardReviews, subjects]);

  // Questions for the chosen subject (cached by the source, so switching back is instant).
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoadError(false);
    Promise.all([getBank(mode, subject), listAttempts(mode, subject).catch(() => [] as QuestionAttempt[])])
      .then(([bank, attempts]) => !cancelled && setLoaded({ subject, bank, attempts }))
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [enabled, mode, subject, reload]);

  useEffect(() => writeLast(subject, drill), [subject, drill]);

  const bank = loaded?.subject === subject ? loaded.bank : null;
  const attempts = useMemo(() => (loaded?.subject === subject ? loaded.attempts : []), [loaded, subject]);
  const pool = useMemo(() => forTier(bank ?? [], tier), [bank, tier]);
  const status: ContentStatus = !enabled ? 'off' : loadError ? 'error' : bank === null ? 'loading' : pool.length === 0 ? 'empty' : 'ready';
  const questions = status === 'ready';

  const reference = subjectReference(subject);
  const short = SUBJECTS[subject]?.short ?? subject;
  const recent = useMemo(() => recentIds(attempts), [attempts]);
  const redoDue = useMemo(() => splitRedo(redoEntries(attempts)).due.map((entry) => entry.questionId), [attempts]);
  const counts = useMemo(() => topicCounts(bank ?? [], tier), [bank, tier]);
  const drillCounts = useMemo(() => new Map([...counts].map(([id, c]) => [id, c.mcq + c.theory + c.practical])), [counts]);
  const totalFor = (id: string) => drillCounts.get(id) ?? 0;

  // ── Warm-Up ──
  const warm = useMemo(() => (bank ? buildWarmUp(bank, { tier, redoIds: redoDue, recent, random: seededRandom(seed) }) : null), [bank, tier, redoDue, recent, seed]);
  const warmRedo = warm ? warm.questions.filter((q) => redoDue.includes(q.id)).length : 0;
  const warmQuiz = warm ? warm.questions.length - warmRedo : 0;

  // ── Drill: suggested topic (Up Next, then a weak spot, then the best-stocked topic) ──
  const suggestion = useMemo(() => {
    const withQuestions = subjectTopics(subject).filter((t) => totalFor(t.id) > 0);
    if (withQuestions.length === 0) return null;
    const upNext = metrics.queue.items.find((item) => !item.completed && item.subject === subject && item.topicId && totalFor(item.topicId) > 0);
    if (upNext?.topicId) return { topicId: upNext.topicId, reason: 'Up Next', taskId: upNext.taskId };
    const ranked = [...withQuestions].sort((a, b) => RAG_RANK[data.mastery[a.id]?.rag ?? 'none'] - RAG_RANK[data.mastery[b.id]?.rag ?? 'none']);
    const weak = ranked.find((t) => data.mastery[t.id]?.rag === 'red' || data.mastery[t.id]?.rag === 'amber');
    if (weak) return { topicId: weak.id, reason: 'Weak spot', taskId: null };
    return { topicId: [...withQuestions].sort((a, b) => totalFor(b.id) - totalFor(a.id))[0].id, reason: null, taskId: null };
    // counts drives totalFor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts, data.mastery, metrics.queue.items, subject]);
  const chosenTopic = drillTopic && totalFor(drillTopic) > 0 ? drillTopic : suggestion?.topicId ?? null;
  const isSuggested = Boolean(suggestion && chosenTopic === suggestion.topicId && suggestion.reason);
  const drillPlan = useMemo(
    () => (bank && chosenTopic ? buildTopicDrill(bank, { topicId: chosenTopic, tier, recent, random: seededRandom(seed) }) : null),
    [bank, chosenTopic, tier, recent, seed],
  );

  // A deep-linked topic (Up Next, the queue, a cycle-test task) that has no questions yet.
  const missingTopic = status === 'ready' && initial.topic && drillTopic === initial.topic && totalFor(initial.topic) === 0 ? initial.topic : null;

  // ── Match Sim ──
  const papers = useMemo(() => (reference?.papers ?? []).filter((p) => p.tier === 'all' || p.tier === tier), [reference, tier]);
  const weights = reference?.topicWeights ?? {};
  const paperStats = useMemo(
    () =>
      papers.map((paper) => {
        const paperPool = bank ? poolForPaper(bank, paper) : [];
        return { paper, pool: paperPool, coverage: coverageFor(paperPool, paperWeights(paper, weights)) };
      }),
    // weights comes from the static reference
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bank, papers],
  );
  const defaultPaper = paperStats.find((s) => s.paper.format === 'theory' && s.pool.length > 0) ?? paperStats.find((s) => s.pool.length > 0) ?? paperStats[0];
  const current = paperStats.find((s) => s.paper.code === paperCode) ?? defaultPaper ?? null;
  const paper = current?.paper ?? null;
  const paperTopicCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of current?.pool ?? []) map.set(q.topicId, (map.get(q.topicId) ?? 0) + 1);
    return map;
  }, [current]);
  const syllabusOpen = (current?.coverage ?? 0) >= SYLLABUS_COVERAGE_NEEDED;
  const effectiveScope = scope ?? (syllabusOpen ? 'syllabus' : 'topics');
  const scopeTopics = useMemo(() => (matchTopics ?? [...paperTopicCounts.keys()]).filter((id) => paperTopicCounts.has(id)), [matchTopics, paperTopicCounts]);
  const matchScope: MatchScope = effectiveScope === 'syllabus' ? { kind: 'syllabus' } : { kind: 'topics', topicIds: scopeTopics };
  const match = useMemo(
    () => (bank && paper ? buildMatchSim(bank, paper, weights, matchScope, seededRandom(seed)) : null),
    // matchScope is rebuilt each render from these
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bank, paper, effectiveScope, scopeTopics, seed],
  );
  const thresholds = paper ? reference?.gradeThresholds?.papers[paper.code] : undefined;
  const series = thresholdSeries(reference?.gradeThresholds?.source);
  const coveragePct = Math.round((current?.coverage ?? 0) * 100);
  const matchNote = (forPaper: NonNullable<typeof paper>): string => {
    const marked = thresholds
      ? `Marked for you at the end, with an estimated grade${series ? ` from the ${series} grade thresholds` : ''}.`
      : 'Marked for you at the end.';
    if (effectiveScope === 'syllabus' && !syllabusOpen) {
      return `Whole-syllabus papers open once StudyFit has questions for most of the syllabus (${coveragePct}% so far). Choose Topics to build one now.`;
    }
    if (match?.questions && match.short) {
      const have = forPaper.sections?.length
        ? `${match.questions.length} questions, ${match.marks} marks`
        : forPaper.format === 'mcq'
          ? `${match.questions.length} of ${paperTarget(forPaper)} questions`
          : `${match.marks} of ${paperTarget(forPaper)} marks`;
      return `Shorter than the real paper (${have}), so the time is cut to match. ${marked}`;
    }
    return `${marked} A StudyFit mock, not an official Cambridge paper.`;
  };

  // Focus Lock follows the drill (on for Drill and Match Sim) until the student changes it.
  const pickDrill = (next: Intensity) => {
    setDrill(next);
    setFocusLock(next !== 'warmup');
  };
  const pickSubject = (next: SubjectCode) => {
    setSubject(next);
    setDrillTopic(null);
    setFocusTopic(defaultTopic(next, data.mastery));
    setPaperCode(null);
    setScope(null);
    setMatchTopics(null);
  };
  const pickTier = (next: Tier) => {
    setTier(next);
    writeTier(next);
    setPaperCode(null);
    setScope(null);
    setMatchTopics(null);
  };

  // ── What Start does ──
  const lengths: Record<Intensity, string> = {
    warmup: questions && warm && warm.questions.length > 0 ? formatMinutes(warm.minutes) : questions ? `${WARM_UP_MINUTES.min}–${WARM_UP_MINUTES.max} min` : formatMinutes(MODES.warmup.minutes),
    drill: questions && drillPlan && drillPlan.questions.length > 0 ? formatMinutes(drillPlan.minutes) : formatMinutes(MODES.drill.minutes),
    match: questions && match?.questions ? formatMinutes(match.minutes) : paper ? formatMinutes(paper.minutes) : formatMinutes(MODES.match.minutes),
  };

  const plan = ((): { ready: boolean; minutes: number; reason?: string; run: () => void } => {
    if (!questions) return { ready: false, minutes: MODES[drill].minutes, reason: status === 'error' ? 'Questions didn’t load' : 'Coming soon', run: () => undefined };
    if (drill === 'warmup') {
      if (!warm || warm.questions.length === 0) return { ready: false, minutes: MODES.warmup.minutes, reason: `Coming soon at ${tier === 'core' ? 'Core' : 'Extended'} level`, run: () => undefined };
      return {
        ready: true,
        minutes: warm.minutes,
        run: () => {
          const ok = startQuestions({ subject, setMode: 'warmup', intensity: 'warmup', title: `Warm-Up · ${short}`, label: 'Warm-Up', questions: warm.questions, minutes: warm.minutes, tier, focusLock });
          if (ok) setSeed(newSeed());
        },
      };
    }
    if (drill === 'drill') {
      const topic = chosenTopic ? getTopic(chosenTopic) : null;
      if (!drillPlan || !topic || drillPlan.questions.length === 0) return { ready: false, minutes: MODES.drill.minutes, reason: 'Choose a topic with questions.', run: () => undefined };
      return {
        ready: true,
        minutes: drillPlan.minutes,
        run: () => {
          const ok = startQuestions({
            subject,
            setMode: 'topic',
            intensity: 'drill',
            title: `${topic.number} ${topic.title}`,
            label: 'Drill',
            questions: drillPlan.questions,
            minutes: drillPlan.minutes,
            topicIds: [topic.id],
            tier,
            focusLock,
            taskId: isSuggested && suggestion?.reason === 'Up Next' ? suggestion.taskId : null,
          });
          if (ok) setSeed(newSeed());
        },
      };
    }
    if (!paper || !match?.questions) {
      const reason = !paper ? 'Coming soon' : match?.reason === 'coverage' ? 'Choose topics to build a paper now' : 'Coming soon for this paper';
      return { ready: false, minutes: paper?.minutes ?? MODES.match.minutes, reason, run: () => undefined };
    }
    const questionsForPaper = match.questions;
    return {
      ready: true,
      minutes: match.minutes,
      run: () => {
        const ok = startQuestions({
          subject,
          setMode: 'mock',
          intensity: 'match',
          title: `StudyFit mock · ${short} ${splitPaperName(paper.name)[0]}`,
          label: 'Match Sim',
          questions: questionsForPaper,
          minutes: match.minutes,
          paperCode: paper.code,
          tier: paper.tier === 'all' ? tier : paper.tier,
          focusLock,
        });
        if (ok) setSeed(newSeed());
      },
    };
  })();

  // ── Secondary actions ──
  const redoQuestions = useMemo(() => {
    if (!bank) return [];
    const ids = new Set(redoDue.slice(0, 10));
    return bank.filter((q) => ids.has(q.id));
  }, [bank, redoDue]);
  const startRedo = () =>
    startQuestions({
      subject,
      setMode: 'redo',
      intensity: 'warmup',
      title: `Redo · ${short}`,
      label: 'Redo',
      questions: redoQuestions,
      minutes: Math.min(45, Math.max(10, Math.ceil(minutesFor(redoQuestions) / 5) * 5)),
      tier,
      focusLock: false,
    });

  const recovery = metrics.todayStats.recoveryMode;
  const taperClash = metrics.taper && metrics.taper.paper.subject === subject && drill !== 'warmup';
  const soonPapers = useMemo(() => new Set(paperStats.filter((st) => st.pool.length === 0).map((st) => st.paper.code)), [paperStats]);

  return (
    <>
      <PageHeader eyebrow={`${short} · ${tier === 'core' ? 'Core' : 'Extended'}`} title="Training" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-7">
          {subjects.length > 1 ? (
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden" role="group" aria-label="Subject">
              {subjects.map((code) => (
                <Chip key={code} selected={code === subject} color={SUBJECTS[code].color} onClick={() => pickSubject(code)}>
                  {SUBJECTS[code].short}
                </Chip>
              ))}
            </div>
          ) : null}

          <div>
            <DrillPicker value={drill} onChange={pickDrill} lengths={lengths} soon={!questions && status !== 'loading'} />
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={drill}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: DURATION.fast, ease: EASE_STANDARD }}
                className="mt-2.5 px-1 text-[13px] leading-relaxed text-muted"
              >
                {DESCRIBE[drill](short)}
              </motion.p>
            </AnimatePresence>
          </div>

          {status === 'loading' ? (
            <div className="space-y-2 rounded-[20px] border border-hairline bg-surface p-4" aria-busy="true" aria-label="Loading questions">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 py-1.5">
                  <Skeleton className="size-8 rounded-[10px]" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </div>
          ) : !questions ? (
            <ComingSoon status={status} subject={short} drill={drill} onRetry={() => setReload((n) => n + 1)} onFocus={() => setFocusOpen(true)} />
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${drill}-${subject}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: DURATION.base, ease: EASE_STANDARD }}
                className="space-y-5"
              >
                {drill === 'warmup' ? (
                  warm && warm.questions.length > 0 ? (
                    <Group footer="Wrong answers come back here, spaced out, until you get them right three times.">
                      <Row icon={RotateCcw} tint="#F59E0B" label="Redo first" value={warmRedo > 0 ? `${warmRedo} ${warmRedo === 1 ? 'question' : 'questions'}` : 'Nothing due'} />
                      <Row icon={Zap} tint="#3B82F6" label="Quick quiz" detail="Marked by the app as you go" value={`${warmQuiz} ${warmQuiz === 1 ? 'question' : 'questions'}`} />
                      <Row icon={Clock} label="Length" value={lengths.warmup} />
                    </Group>
                  ) : (
                    <SoonCard title={`Warm-Up questions at ${tier === 'core' ? 'Core' : 'Extended'} level`} body={`Try the other level, or a Drill on a topic that has questions.`} />
                  )
                ) : null}

                {drill === 'drill' ? (
                  <>
                    {missingTopic ? <SoonCard title={`${topicLabel(missingTopic)}`} body="Questions for this topic are coming soon. Pick a topic below that has them, or use the focus timer under More." /> : null}
                    <Group>
                      <Row
                        icon={BookOpen}
                        tint={INTENSITY_COLOR.drill}
                        label="Topic"
                        detail={isSuggested ? `Suggested · ${suggestion?.reason}` : undefined}
                        value={chosenTopic ? <TopicValue topicId={chosenTopic} rag={data.mastery[chosenTopic]?.rag} /> : 'Choose'}
                        onClick={() => setSheet('drill-topic')}
                        ariaLabel={`Topic: ${chosenTopic ? topicLabel(chosenTopic) : 'none'}. Change topic`}
                      />
                      <Row
                        icon={ListChecks}
                        tint="#10B981"
                        label="Questions"
                        detail={drillPlan ? listStyles(styleCounts(drillPlan.questions)) : undefined}
                        value={drillPlan ? String(drillPlan.questions.length) : '–'}
                      />
                      <Row icon={Clock} label="Length" value={lengths.drill} />
                    </Group>
                  </>
                ) : null}

                {drill === 'match' ? (
                  paper ? (
                    <div className="space-y-3">
                      <PaperPicker
                        papers={papers}
                        value={paper.code}
                        soon={soonPapers}
                        onChange={(code) => {
                          setPaperCode(code);
                          setScope(null);
                          setMatchTopics(null);
                        }}
                      />
                      {(current?.pool.length ?? 0) === 0 ? (
                        <SoonCard title={`${splitPaperName(paper.name)[0]} mocks`} body="This paper needs questions StudyFit hasn’t written yet. Choose a paper marked Ready." />
                      ) : (
                        <Group footer={matchNote(paper)}>
                          <Row icon={Layers} tint="#8B5CF6" label="Covers">
                            <MiniSegmented
                              ariaLabel="What the paper covers"
                              value={effectiveScope}
                              onChange={(next) => setScope(next)}
                              options={[
                                { value: 'syllabus', label: 'Syllabus' },
                                { value: 'topics', label: 'Topics' },
                              ]}
                            />
                          </Row>
                          {effectiveScope === 'topics' ? (
                            <Row
                              icon={BookOpen}
                              tint={INTENSITY_COLOR.match}
                              label="Topics"
                              value={summariseTopics(subject, scopeTopics)}
                              onClick={() => setSheet('match-topics')}
                              ariaLabel={`Topics: ${scopeTopics.length} chosen. Change topics`}
                            />
                          ) : null}
                          <Row
                            icon={FileText}
                            tint="#10B981"
                            label="Paper"
                            value={
                              match?.questions
                                ? `${paper.format === 'mcq' && !paper.sections?.length ? `${match.questions.length} questions` : `${match.marks} marks`} · ${formatMinutes(match.minutes)}`
                                : effectiveScope === 'syllabus' && !syllabusOpen
                                  ? 'Coming soon'
                                  : '–'
                            }
                          />
                        </Group>
                      )}
                    </div>
                  ) : (
                    <SoonCard title={`${short} Match Sims`} body="Full StudyFit mock papers for this subject are coming soon." />
                  )
                ) : null}
              </motion.div>
            </AnimatePresence>
          )}

          <Group>
            <SwitchRow
              icon={Lock}
              tint="#FF5A36"
              label="Focus Lock"
              badge={<span className="ml-1.5 whitespace-nowrap text-[12px] font-semibold text-mastery">+{XP_FOCUS_LOCK_BONUS} XP</span>}
              detail="Fullscreen. Leaving is flagged. Hold 3 s to quit."
              checked={focusLock}
              onChange={setFocusLock}
            />
            {reference && status !== 'off' ? (
              <Row icon={GraduationCap} tint="#0EA5E9" label="Level">
                <MiniSegmented
                  ariaLabel="Level"
                  value={tier}
                  onChange={pickTier}
                  options={[
                    { value: 'core', label: 'Core' },
                    { value: 'extended', label: 'Extended' },
                  ]}
                />
              </Row>
            ) : null}
          </Group>

          {recovery && drill === 'match' ? (
            <Banner tone="wellness" text="Recovery mode is on today. A Warm-Up will do more for you than a full paper." action="Switch to Warm-Up" onAction={() => pickDrill('warmup')} />
          ) : null}
          {taperClash ? <Banner tone="brand" text={`Exam Taper Mode: ${short} is within 72 hours. Keep it light with active recall.`} action="Go light" onAction={() => pickDrill('warmup')} /> : null}

          {/* On phones Start stays in reach above the tab bar (unless the resume card is using that spot). */}
          <div className={cn('z-10 -mx-2 rounded-[22px] px-2 py-2 lg:static lg:mx-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none', !pendingResume && 'sticky bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+5rem)] bg-canvas/80 backdrop-blur-xl')}>
            <Button variant="brand" size="lg" icon={plan.ready ? (focusLock ? Lock : Play) : undefined} className="type-label w-full text-[17px]" disabled={!plan.ready || status === 'loading'} onClick={plan.run}>
              {status === 'loading' ? 'Getting questions ready…' : plan.ready ? `Start ${MODES[drill].label} · ${formatMinutes(plan.minutes)}` : plan.reason}
            </Button>
          </div>

          <Group>
            <Row icon={Layers} tint="#14B8A6" label="Flashcards" detail="Flip, write or match against the clock" value={cardsDue > 0 ? `${cardsDue} due` : undefined} onClick={() => setCardsOpen(true)} />
          </Group>

          <Group label="More">
            {status === 'ready' ? (
              <>
                <Row
                  icon={RotateCcw}
                  tint="#F59E0B"
                  label="Redo only"
                  value={redoDue.length > 0 ? `${redoDue.length} due` : 'Nothing due'}
                  onClick={redoQuestions.length > 0 ? startRedo : undefined}
                />
                <Row icon={Printer} tint="#A855F7" label="Worksheet" value="Practise or print" onClick={() => setWorksheetOpen(true)} />
              </>
            ) : null}
            <Row icon={BookOpen} tint="#10B981" label="Summary" detail="Key points, definitions and formulas for a topic" onClick={() => setSheet('summary-topic')} />
            <Row icon={Timer} tint="#64748B" label="Focus timer" detail="No questions: study from your own notes" onClick={() => setFocusOpen(true)} />
            <Row icon={NotebookPen} tint="#64748B" label="Log an offline session" onClick={() => setLogOpen(true)} />
          </Group>

          <p className="px-1 pb-2 text-center text-[12px] leading-relaxed text-faint">
            StudyFit questions are Cambridge-style practice, not official past papers. Answers the app marks earn 1 XP a mark, self-marked ones half that, up to 40 XP a day.
          </p>
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-5">
          <Soundboard />
        </div>
      </div>

      <TopicSheet
        open={sheet === 'drill-topic'}
        onClose={() => setSheet(null)}
        title="Choose a topic"
        subject={subject}
        mastery={data.mastery}
        selected={chosenTopic ? [chosenTopic] : []}
        onChange={([id]) => setDrillTopic(id ?? null)}
        counts={drillCounts}
        showSoon
        note="Topics marked Coming soon don’t have StudyFit questions yet."
      />
      <TopicSheet
        open={sheet === 'summary-topic'}
        onClose={() => setSheet(null)}
        title="Summary for which topic?"
        subject={subject}
        mastery={data.mastery}
        selected={[]}
        onChange={([id]) => setSummaryTopic(id ?? null)}
      />
      <TopicSummarySheet topicId={summaryTopic} onClose={() => setSummaryTopic(null)} />
      <TopicSheet
        open={sheet === 'focus-topic'}
        onClose={() => setSheet(null)}
        title="Choose a topic"
        subject={subject}
        mastery={data.mastery}
        selected={[focusTopic]}
        onChange={([id]) => id && setFocusTopic(id)}
      />
      <TopicSheet
        open={sheet === 'match-topics'}
        onClose={() => setSheet(null)}
        title="Choose topics"
        subject={subject}
        mastery={data.mastery}
        multiple
        selected={scopeTopics}
        onChange={(ids) => setMatchTopics(ids)}
        counts={paperTopicCounts}
        note={paper ? `Topics with ${splitPaperName(paper.name)[1].toLowerCase()} questions for ${splitPaperName(paper.name)[0]}.` : undefined}
      />
      <FocusTimerSheet
        open={focusOpen && sheet === null}
        onClose={() => setFocusOpen(false)}
        topicId={focusTopic}
        onChooseTopic={() => setSheet('focus-topic')}
        minutes={focusMinutes}
        onMinutes={setFocusMinutes}
        focusLock={focusLock}
        onFocusLock={setFocusLock}
        rag={data.mastery[focusTopic]?.rag}
        onStart={() => {
          setFocusOpen(false);
          startFocus({ subject, topicId: focusTopic, intensity: focusMinutes >= 60 ? 'match' : focusMinutes >= 35 ? 'drill' : 'warmup', minutes: focusMinutes, title: topicLabel(focusTopic), focusLock });
        }}
      />
      {bank ? (
        <WorksheetSheet
          open={worksheetOpen}
          onClose={() => setWorksheetOpen(false)}
          subject={subject}
          tier={tier}
          bank={bank}
          topicIds={[...counts.keys()]}
          onStart={(picked, title, seeds) => {
            setWorksheetOpen(false);
            const minutes = Math.min(90, Math.max(10, Math.ceil(minutesFor(picked) / 5) * 5));
            startQuestions({ subject, setMode: 'worksheet', intensity: minutes >= 60 ? 'match' : minutes >= 35 ? 'drill' : 'warmup', title, label: 'Worksheet', questions: picked, minutes, tier, seeds, focusLock });
          }}
          onPrint={(query) => router.push(`/training/worksheet?${query}`)}
        />
      ) : null}
      <LogSessionSheet open={logOpen} onClose={() => setLogOpen(false)} />
      <FlashcardsSheet open={cardsOpen} onClose={() => setCardsOpen(false)} subject={subject} topicId={chosenTopic} />
    </>
  );
}

function styleCounts(questions: readonly QuestionDoc[]): Record<PaperStyle, number> {
  const counts: Record<PaperStyle, number> = { mcq: 0, theory: 0, practical: 0 };
  for (const q of questions) counts[q.style ?? (q.type === 'mcq' ? 'mcq' : 'theory')] += 1;
  return counts;
}

function summariseTopics(subject: SubjectCode, topicIds: readonly string[]): string {
  if (topicIds.length === 0) return 'Choose';
  if (topicIds.length === 1) return topicLabel(topicIds[0]);
  const chapters = new Set(topicIds.map((id) => CHAPTERS[subject]?.find((c) => c.topics.some((t) => t.id === id))?.title).filter(Boolean));
  return chapters.size === 1 ? `${[...chapters][0]} · ${topicIds.length}` : `${topicIds.length} topics`;
}

function TopicValue({ topicId, rag }: { topicId: string; rag?: keyof typeof RAG_META }) {
  const topic = getTopic(topicId);
  return (
    <span className="inline-flex max-w-full items-center justify-end gap-2">
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: rag ? RAG_META[rag].color : 'var(--hairline-strong)' }} aria-hidden />
      <span className="truncate">{topic ? `${topic.number} ${topic.title}` : topicLabel(topicId)}</span>
    </span>
  );
}

const DESCRIBE: Record<Intensity, (subject: string) => string> = {
  warmup: () => 'Questions you dropped marks on come first, then a quick quiz the app marks for you.',
  drill: (subject) => `One topic in the styles of your ${subject} papers, under light time pressure.`,
  match: () => 'A full StudyFit mock with the real paper’s timing and structure, marked at the end.',
};

/** A workout with nothing to practise yet: say so plainly, and offer the timer as the honest alternative. */
function ComingSoon({ status, subject, drill, onRetry, onFocus }: { status: ContentStatus; subject: string; drill: Intensity; onRetry: () => void; onFocus: () => void }) {
  if (status === 'error') {
    return (
      <SoonCard
        title="Questions didn’t load"
        body="Check your connection and try again."
        action={
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    );
  }
  return (
    <SoonCard
      title={`${subject} ${drill === 'match' ? 'Match Sims' : 'questions'}`}
      body={`StudyFit is writing ${subject} questions now. Until they arrive, the focus timer under More works with your own notes.`}
      action={
        <Button variant="secondary" size="sm" icon={Timer} onClick={onFocus}>
          Focus timer
        </Button>
      }
    />
  );
}

function SoonCard({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-[20px] border border-dashed border-hairline-strong bg-fill px-5 py-5">
      <span className="type-label inline-flex items-center gap-1.5 rounded-full bg-ink/[0.07] px-2.5 py-1 text-[12px] text-muted">
        <Hourglass className="size-3.5" aria-hidden /> Coming soon
      </span>
      <h2 className="type-title mt-3 text-[26px] text-ink">{title}</h2>
      <p className="mt-2 max-w-[46ch] text-[14px] leading-relaxed text-muted">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </section>
  );
}

function FocusTimerSheet(props: {
  open: boolean;
  onClose: () => void;
  topicId: string;
  rag?: keyof typeof RAG_META;
  onChooseTopic: () => void;
  minutes: number;
  onMinutes: (minutes: number) => void;
  focusLock: boolean;
  onFocusLock: (on: boolean) => void;
  onStart: () => void;
}) {
  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      title="Focus timer"
      footer={
        <Button variant="brand" size="lg" icon={props.focusLock ? Lock : Play} className="w-full" onClick={props.onStart}>
          Start · {formatMinutes(props.minutes)}
        </Button>
      }
    >
      <p className="mb-4 text-[14px] leading-relaxed text-muted">A plain timer for studying from your notes, a textbook or a paper from your teacher. It fills your Focus ring like any workout.</p>
      <div className="space-y-4">
        <Group>
          <Row icon={BookOpen} tint="#64748B" label="Topic" value={<TopicValue topicId={props.topicId} rag={props.rag} />} onClick={props.onChooseTopic} ariaLabel={`Topic: ${topicLabel(props.topicId)}. Change topic`} />
          <SwitchRow icon={Lock} tint="#FF5A36" label="Focus Lock" detail="Fullscreen. Leaving is flagged." checked={props.focusLock} onChange={props.onFocusLock} />
        </Group>
        <div>
          <p className="mb-2 px-1 text-[13px] font-medium text-muted">Length</p>
          <MinutePicker options={FOCUS_MINUTES} value={props.minutes} onChange={props.onMinutes} />
        </div>
      </div>
    </Sheet>
  );
}

function Banner({ tone, text, action, onAction }: { tone: 'wellness' | 'brand'; text: string; action: string; onAction: () => void }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3 rounded-[20px] border p-3.5 text-[13px] text-ink', tone === 'wellness' ? 'border-wellness/30 bg-wellness/[0.08]' : 'border-brand/30 bg-brand/[0.08]')}>
      <Moon className={cn('size-4 shrink-0', tone === 'wellness' ? 'text-wellness' : 'text-brand')} aria-hidden />
      <span className="min-w-0 flex-1">{text}</span>
      <Button variant="secondary" size="sm" onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}
