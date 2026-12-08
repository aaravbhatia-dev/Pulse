'use client';

import { motion } from 'framer-motion';
import { Award, Eye, Lock, ShieldAlert, Sparkles, Target, Trophy, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { SubjectBadge } from '@/components/ui/SubjectBadge';
import { MARK_LOSS_TAGS, MODES, RAG_META, XP_FOCUS_LOCK_BONUS, XP_PER_DEBRIEF } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { bestScore } from '@/lib/metrics';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { SUBJECTS, topicLabel } from '@/lib/syllabus';
import { inferMarkLossTags, ragForRatio, setResult, topicReviews, weakTopics } from '@/lib/qbank/drills';
import { gradeForPaper } from '@/lib/qbank/reference';
import { loadSet } from '@/lib/qbank/session';
import type { DebriefOutcome, MarkLossTag, Rag } from '@/lib/types';

const RAG_ORDER: Rag[] = ['red', 'amber', 'green'];

export function DebriefSheet() {
  const { debrief, data, actions } = useStudyFit();
  const [confidence, setConfidence] = useState<Rag | null>(null);
  const [logScore, setLogScore] = useState(false);
  const [score, setScore] = useState('');
  const [tags, setTags] = useState<MarkLossTag[]>([]);
  const [outcome, setOutcome] = useState<DebriefOutcome | null>(null);
  const [summary, setSummary] = useState<{ minutes: number; label: string } | null>(null);

  const draftKey = debrief ? `${debrief.startedAt}:${debrief.endedAt}` : null;

  // A question session fills the debrief from its marks: the score, a suggested confidence,
  // where marks slipped, weak topics, and (Match Sims) the paper score and a grade estimate.
  const questionSummary = useMemo(() => {
    if (debrief?.content?.kind !== 'questions') return null;
    const stored = loadSet(debrief.content.setId);
    const result = setResult(stored);
    if (!stored || !result) return null;
    const mock = stored.set.mode === 'mock';
    const ratio = mock ? result.paperRatio : result.accuracy;
    const max = mock ? result.setMax ?? result.answeredMax : result.answeredMax;
    return {
      stored,
      mock,
      label: debrief.content.label ?? 'Questions',
      awarded: result.awarded,
      max,
      answered: result.answered,
      questions: result.questions,
      xp: result.xp,
      ratio,
      percent: ratio === null ? null : Math.round(ratio * 100),
      grade: mock ? gradeForPaper(stored.set.subject, stored.set.paperCode, result.awarded, result.setMax) : null,
      // An abandoned mock isn't a paper score: at least half the questions must be answered.
      scored: mock && ratio != null && result.answered * 2 >= result.questions,
      weak: weakTopics(stored).slice(0, 3),
      // Mixed sets review each topic they tested well enough; a one-topic Drill uses the confidence below.
      reviews: debrief.topicId ? [] : topicReviews(stored),
      multiTopic: !debrief.topicId,
    };
  }, [debrief]);

  useEffect(() => {
    if (!draftKey || !debrief) return;
    const summary = questionSummary;
    setConfidence(summary?.ratio == null ? null : ragForRatio(summary.ratio));
    setScore(summary?.scored && summary.percent != null ? String(summary.percent) : '');
    setTags(summary ? inferMarkLossTags(summary.stored, debrief.actualMinutes >= debrief.plannedMinutes) : []);
    // No score typing for question sessions: a Match Sim logs its own paper score.
    setLogScore(summary ? summary.scored : debrief.intensity !== 'warmup');
    setOutcome(null);
  }, [draftKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const pr = useMemo(() => (debrief && data ? bestScore(data.sessions, debrief.subject) : null), [debrief, data]);
  const parsedScore = score.trim() === '' ? null : Math.min(100, Math.max(0, Number(score)));
  const scoreValid = !logScore || score.trim() === '' || Number.isFinite(parsedScore);
  const open = Boolean(debrief) || Boolean(outcome);
  const lockBonus = debrief && debrief.focusLock && debrief.distractionCount === 0 ? XP_FOCUS_LOCK_BONUS : 0;
  const isQuestions = Boolean(questionSummary);
  const step = { confidence: 1, score: 2, tags: isQuestions ? 2 : 3 };

  const save = (completed: boolean) => {
    if (!debrief) return;
    setSummary({ minutes: debrief.actualMinutes, label: `${MODES[debrief.intensity].label} · ${SUBJECTS[debrief.subject].short}` });
    const result = actions.submitDebrief({
      confidence: completed ? confidence : null,
      paperScore: completed && logScore && parsedScore != null && Number.isFinite(parsedScore) ? Math.round(parsedScore * 10) / 10 : null,
      markLossTags: completed ? tags : [],
      completed,
      topicReviews: completed ? questionSummary?.reviews : undefined,
    });
    if (result) setOutcome(result);
  };

  const close = () => {
    setOutcome(null);
    setSummary(null);
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      dismissible={Boolean(outcome)}
      title={outcome ? 'Session logged' : 'Post-session debrief'}
      description={
        outcome
          ? summary
            ? `${summary.minutes} min ${summary.label}`
            : undefined
          : debrief
            ? `${debrief.actualMinutes} of ${debrief.plannedMinutes} min · ${debrief.title}`
            : undefined
      }
      footer={
        outcome ? (
          <div className="flex gap-2">
            <Button
              variant="tinted"
              tint="#D97706"
              icon={Eye}
              className="flex-1"
              onClick={() => {
                close();
                actions.openRecovery('guided');
              }}
            >
              5-min recovery
            </Button>
            <Button variant="primary" className="flex-1" onClick={close}>
              Done
            </Button>
          </div>
        ) : debrief ? (
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => save(false)}>
              Skip debrief
            </Button>
            <Button variant="brand" className="flex-1" disabled={!confidence || !scoreValid} onClick={() => save(true)} icon={Zap}>
              Save · +{debrief.actualMinutes + XP_PER_DEBRIEF + lockBonus} XP
            </Button>
          </div>
        ) : null
      }
    >
      {outcome ? (
        <div className="py-2 text-center">
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 18 }}
            className="mx-auto grid size-24 place-items-center rounded-full bg-brand/15"
          >
            <Zap className="size-10 text-brand" strokeWidth={2.25} aria-hidden />
          </motion.div>
          <p className="type-score mt-4 text-[52px] text-ink">+{outcome.xpEarned} XP</p>
          <p className="mt-2 text-sm text-muted">XP earned. Your rings and squad leaderboard are updated.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {outcome.newPr ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-mastery/15 px-3 py-1.5 text-[13px] font-semibold text-ink">
                <Trophy className="size-4 text-mastery" aria-hidden />
                {outcome.newPr.previous == null
                  ? `First ${SUBJECTS[outcome.newPr.subject].short} score: ${outcome.newPr.score}% baseline`
                  : `New PR: ${outcome.newPr.score}% (was ${outcome.newPr.previous}%)`}
              </span>
            ) : null}
            {outcome.focusBonusXp > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-3 py-1.5 text-[13px] font-semibold text-ink">
                <Lock className="size-4 text-brand" aria-hidden /> Unbroken focus · +{outcome.focusBonusXp} XP
              </span>
            ) : null}
            {outcome.ringsJustClosed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-3 py-1.5 text-[13px] font-semibold text-ink">
                <Award className="size-4 text-brand" aria-hidden /> All 3 rings closed
              </span>
            ) : null}
          </div>
          <p className="mx-auto mt-6 max-w-xs text-[13px] leading-relaxed text-faint">
            Your eyes have been locked on a page. A 5-minute eye and stretch routine resets focus for the next block.
          </p>
        </div>
      ) : debrief ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <SubjectBadge subject={debrief.subject} />
            <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-[12px] font-medium text-muted">{MODES[debrief.intensity].label}</span>
            {debrief.source === 'manual' ? (
              <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-[12px] font-medium text-muted">Logged manually</span>
            ) : null}
          </div>

          {questionSummary ? (
            <section className="rounded-2xl border border-hairline bg-fill p-4">
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-faint">{questionSummary.mock ? `${questionSummary.label} · StudyFit mock` : questionSummary.label}</p>
              {questionSummary.answered > 0 ? (
                <>
                  <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-ink">
                    <span className="text-[28px] font-semibold leading-none tabular-nums">{questionSummary.percent}%</span>
                    <span className="text-[14px] tabular-nums text-muted">
                      {questionSummary.awarded}/{questionSummary.max} marks
                      {questionSummary.xp > 0 ? ` · +${questionSummary.xp} XP` : ''}
                    </span>
                  </p>
                  {questionSummary.mock ? (
                    <p className="mt-1.5 text-[13px] text-muted">
                      {questionSummary.grade ? (
                        <>
                          Estimated grade <span className="font-semibold text-ink">{questionSummary.grade}</span> · an estimate, not an official result.{' '}
                        </>
                      ) : (
                        'Grade estimates need a full-length paper. '
                      )}
                      {!questionSummary.scored ? (
                        'Answer at least half the paper to log it as a paper score.'
                      ) : pr != null && questionSummary.percent != null && questionSummary.percent > pr ? (
                        <span className="font-semibold text-mastery">New PR!</span>
                      ) : (
                        'Logged as your paper score.'
                      )}
                    </p>
                  ) : null}
                  {questionSummary.weak.length > 0 ? (
                    <div className="mt-3 border-t border-hairline pt-3">
                      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                        <Target className="size-3.5 text-brand" aria-hidden /> Work on next
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {questionSummary.weak.map((w) => (
                          <li key={w.topicId} className="flex items-center justify-between gap-3 text-[13px]">
                            <span className="min-w-0 truncate text-ink">{topicLabel(w.topicId)}</span>
                            <span className="shrink-0 tabular-nums text-muted">
                              {w.awarded}/{w.max}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1.5 text-[12px] text-faint">These come up in Up Next. Missed questions wait in your Redo list.</p>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="mt-1 text-[13px] text-muted">No answers were saved, so there’s nothing to mark. Your minutes still count.</p>
              )}
            </section>
          ) : null}

          <section>
            <h3 className="text-sm font-semibold text-ink">
              {step.confidence} · {questionSummary?.multiTopic ? 'How confident do you feel overall?' : 'How confident are you on this topic now?'}
            </h3>
            {questionSummary?.ratio != null ? <p className="mt-0.5 text-[12px] text-faint">Suggested from your score. Change it if it feels wrong.</p> : null}
            <div className="mt-3 grid grid-cols-3 gap-2">
              {RAG_ORDER.map((rag) => {
                const meta = RAG_META[rag];
                const selected = confidence === rag;
                return (
                  <motion.button
                    key={rag}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setConfidence(rag)}
                    aria-pressed={selected}
                    className={cn('rounded-2xl border p-3 text-left transition-colors', selected ? 'border-transparent' : 'border-hairline bg-fill hover:bg-ink/[0.05]')}
                    style={selected ? { backgroundColor: `${meta.color}22`, boxShadow: `inset 0 0 0 1.5px ${meta.color}` } : undefined}
                  >
                    <span className="block size-3 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
                    <span className="mt-2 block text-[13px] font-semibold text-ink">{meta.short}</span>
                    <span className="block text-[11px] leading-snug text-muted">{meta.label}</span>
                  </motion.button>
                );
              })}
            </div>
            {confidence ? <p className="mt-2 text-[12px] text-faint">{RAG_META[confidence].hint}</p> : null}
          </section>

          {isQuestions ? null : (
          <section>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-ink">{step.score} · Past-paper score</h3>
              <button
                type="button"
                role="switch"
                aria-checked={logScore}
                onClick={() => setLogScore((v) => !v)}
                className={cn('relative h-6 w-11 rounded-full transition-colors', logScore ? 'bg-mastery' : 'bg-ink/15')}
              >
                <span className="sr-only">Log a past-paper score</span>
                <motion.span
                  layout
                  transition={{ type: 'spring', stiffness: 600, damping: 34 }}
                  className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow', logScore ? 'right-0.5' : 'left-0.5')}
                />
              </button>
            </div>
            {logScore ? (
              <div className="mt-3 flex items-center gap-3">
                <div className="relative w-32">
                  <Input
                    inputMode="decimal"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    placeholder="0–100"
                    value={score}
                    onChange={(event) => setScore(event.target.value)}
                    className="pr-8 tabular-nums"
                    aria-label="Past-paper score percentage"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-faint">%</span>
                </div>
                <p className="text-[13px] text-muted">
                  {pr != null ? (
                    <>
                      PR in {SUBJECTS[debrief.subject].short}: <span className="font-semibold tabular-nums text-ink">{pr}%</span>
                      {parsedScore != null && parsedScore > pr ? <span className="ml-2 font-semibold text-mastery">New PR!</span> : null}
                    </>
                  ) : (
                    'Your first score sets your PR baseline.'
                  )}
                </p>
              </div>
            ) : (
              <p className="mt-1.5 text-[12px] text-faint">Optional. Track Personal Records per subject.</p>
            )}
          </section>
          )}

          <section>
            <h3 className="text-sm font-semibold text-ink">{step.tags} · Where did marks slip?</h3>
            {isQuestions && tags.length > 0 ? <p className="mt-0.5 text-[12px] text-faint">Suggested from your answers. Tap to change.</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {MARK_LOSS_TAGS.map((tag) => (
                <Chip
                  key={tag.id}
                  selected={tags.includes(tag.id)}
                  color="#EF4444"
                  onClick={() => setTags((current) => (current.includes(tag.id) ? current.filter((t) => t !== tag.id) : [...current, tag.id]))}
                >
                  {tag.label}
                </Chip>
              ))}
            </div>
            {tags.length > 0 ? (
              <ul className="mt-3 space-y-1">
                {MARK_LOSS_TAGS.filter((t) => tags.includes(t.id)).map((tag) => (
                  <li key={tag.id} className="flex gap-2 text-[12px] text-muted">
                    <Sparkles className="mt-0.5 size-3 shrink-0 text-wellness" aria-hidden />
                    {tag.tip}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="rounded-2xl border border-hairline bg-fill p-3.5 text-[13px]">
            <div className="flex justify-between text-muted">
              <span>Focus minutes</span>
              <span className="tabular-nums text-ink">+{debrief.actualMinutes} XP</span>
            </div>
            <div className="mt-1 flex justify-between text-muted">
              <span>Debrief bonus</span>
              <span className="tabular-nums text-ink">+{XP_PER_DEBRIEF} XP</span>
            </div>
            {lockBonus > 0 ? (
              <div className="mt-1 flex justify-between text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="size-3.5 text-brand" aria-hidden /> Unbroken Focus Lock bonus
                </span>
                <span className="tabular-nums text-ink">+{lockBonus} XP</span>
              </div>
            ) : debrief.distractionCount > 0 ? (
              <div className="mt-1 flex justify-between text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldAlert className="size-3.5 text-red-500" aria-hidden /> Focus Lock broken · left {debrief.distractionCount}×
                </span>
                <span className="tabular-nums text-faint">+0 XP</span>
              </div>
            ) : null}
            <p className="mt-2 text-[11px] text-faint">Close all 3 rings today for a 1.5× Balance Multiplier on the squad leaderboard.</p>
          </section>
        </div>
      ) : null}
    </Sheet>
  );
}
