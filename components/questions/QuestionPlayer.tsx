'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronRight, Flag, FileQuestion, Minus, RotateCcw, Target, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatedNumber } from '@/components/motion/primitives';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProgressBar } from '@/components/ui/Progress';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { DISCOVERY_KEYS, writeKey } from '@/lib/discovery';
import { DURATION, EASE_STANDARD, haptic } from '@/lib/motion';
import { setResult, weakTopics } from '@/lib/qbank/drills';
import { markQuestion } from '@/lib/qbank/marking';
import { gradeForPaper } from '@/lib/qbank/reference';
import { loadSet, updateProgress, type SetProgress, type StoredSet } from '@/lib/qbank/session';
import { getBank, newAttemptId, reportQuestion, submitAttempt, type ReportReason } from '@/lib/qbank/source';
import type { PartResponse, QuestionDoc } from '@/lib/qbank/types';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { topicLabel } from '@/lib/syllabus';
import { partOrder, QuestionView, questionNeedsMarking, type QuestionStage } from './QuestionView';

/**
 * The question set's content panel inside the session engine (Zen Focus): answer, check,
 * self-mark where needed, submit (the server marks and pays XP), next. Progress survives
 * a refresh. Ending the set hands back to the shared debrief.
 */
export function QuestionPlayer({ setId, onFinish }: { setId: string; onFinish: () => void }) {
  const { mode, actions } = useStudyFit();
  const toast = useToast();
  const [stored, setStored] = useState<StoredSet | null>(() => loadSet(setId));
  const [bank, setBank] = useState<Map<string, QuestionDoc> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const questionStarted = useRef(Date.now());
  const subject = stored?.set.subject;

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;
    getBank(mode, subject)
      .then((questions) => !cancelled && setBank(new Map(questions.map((q) => [q.id, q]))))
      .catch(() => !cancelled && setLoadError('Questions could not load. Check your connection, then try again.'));
    return () => {
      cancelled = true;
    };
  }, [mode, subject]);

  const update = useCallback(
    (fn: (progress: SetProgress) => SetProgress) => {
      const next = updateProgress(setId, fn);
      if (next) setStored(next);
    },
    [setId],
  );

  const items = useMemo(() => (stored && bank ? stored.set.items.filter((item) => bank.has(item.questionId)) : []), [stored, bank]);
  const progress = stored?.progress;
  const index = progress?.index ?? 0;
  const finished = Boolean(progress?.finishedAt) || (bank !== null && index >= items.length);
  const item = items[Math.min(index, Math.max(items.length - 1, 0))];
  const question = item && bank ? bank.get(item.questionId) ?? null : null;
  const responses: PartResponse[] = (item && progress?.responses[item.questionId]) || [];
  const result = item ? progress?.results[item.questionId] ?? null : null;
  const stage: QuestionStage = result ? 'done' : item && progress?.revealed[item.questionId] ? 'mark' : 'answer';
  const isLast = index >= items.length - 1;

  useEffect(() => {
    questionStarted.current = Date.now();
    setSaveError(null);
  }, [item?.questionId]);

  const setResponse = useCallback(
    (part: number, patch: Partial<PartResponse>) => {
      if (!item) return;
      update((p) => {
        const list = [...(p.responses[item.questionId] ?? [])];
        list[part] = { ...list[part], ...patch };
        return { ...p, responses: { ...p.responses, [item.questionId]: list } };
      });
    },
    [item, update],
  );

  const canCheck = Boolean(
    question?.parts.every((part, i) => (part.kind === 'mcq' ? responses[i]?.choice !== undefined : part.kind === 'numeric' ? Boolean(responses[i]?.value?.trim()) : true)),
  );

  const submit = useCallback(async () => {
    if (!question || !item || !stored) return;
    setBusy(true);
    setSaveError(null);
    const attemptId = stored.progress.attemptIds[item.questionId] ?? newAttemptId();
    if (!stored.progress.attemptIds[item.questionId]) update((p) => ({ ...p, attemptIds: { ...p.attemptIds, [item.questionId]: attemptId } }));
    try {
      const verdict = await submitAttempt({
        mode,
        attemptId,
        question,
        seed: item.seed,
        responses,
        setId,
        timeMs: Date.now() - questionStarted.current,
      });
      update((p) => ({ ...p, results: { ...p.results, [item.questionId]: verdict } }));
      if (verdict.xp > 0) actions.addBonusXp(verdict.date, verdict.xp);
      haptic(verdict.marksAwarded === verdict.maxMarks ? 'success' : 'light');
    } catch {
      setSaveError(mode === 'demo' ? 'This answer could not be saved.' : 'This answer could not be saved. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }, [actions, item, mode, question, responses, setId, stored, update]);

  const check = useCallback(() => {
    if (!question || !item) return;
    const preview = markQuestion(question, item.seed, responses);
    if (questionNeedsMarking(question, preview.parts)) update((p) => ({ ...p, revealed: { ...p.revealed, [item.questionId]: true } }));
    else void submit();
  }, [item, question, responses, submit, update]);

  const next = useCallback(() => {
    if (isLast) {
      update((p) => ({ ...p, index: items.length, finishedAt: new Date().toISOString() }));
      writeKey(DISCOVERY_KEYS.questionSetDone, '1');
      haptic('success');
    } else {
      update((p) => ({ ...p, index: p.index + 1 }));
    }
  }, [isLast, items.length, update]);

  const skip = useCallback(() => update((p) => ({ ...p, index: Math.min(p.index + 1, items.length) })), [items.length, update]);

  const endEarly = useCallback(() => {
    update((p) => ({ ...p, finishedAt: new Date().toISOString() }));
    if (Object.keys(stored?.progress.results ?? {}).length > 0) writeKey(DISCOVERY_KEYS.questionSetDone, '1');
  }, [stored, update]);

  const primary = stage === 'answer' ? { label: 'Check answer', run: check, disabled: !canCheck } : stage === 'mark' ? { label: 'Submit marks', run: () => void submit(), disabled: false } : { label: isLast ? 'See results' : 'Next question', run: next, disabled: false };

  // Keyboard: 1–4 or A–D picks an option (single multiple-choice questions); Enter runs the main action.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (!question || finished || busy) return;
      if (event.key === 'Enter' && !primary.disabled) {
        event.preventDefault();
        primary.run();
        return;
      }
      const only = question.parts.length === 1 && question.parts[0].kind === 'mcq' ? question.parts[0] : null;
      if (!only || stage !== 'answer' || !item) return;
      const position = '1234'.indexOf(event.key) >= 0 ? '1234'.indexOf(event.key) : 'abcd'.indexOf(event.key.toLowerCase());
      if (position >= 0 && position < only.options.length) setResponse(0, { choice: partOrder(only, item.seed, 0)[position] });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, finished, item, primary, question, setResponse, stage]);

  if (!stored) {
    return <EmptyState icon={FileQuestion} title="This set isn't on this device" body="Finish this session, then start a new drill from Training." action={<Button onClick={onFinish}>Finish session</Button>} />;
  }
  if (loadError) {
    return <EmptyState icon={FileQuestion} title="Questions didn't load" body={loadError} action={<Button onClick={onFinish}>Finish session</Button>} />;
  }
  if (!bank) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-4 w-1/3 rounded-full bg-fill motion-safe:animate-pulse" />
        <div className="h-24 rounded-2xl bg-fill motion-safe:animate-pulse" />
        <div className="h-14 rounded-2xl bg-fill motion-safe:animate-pulse" />
      </div>
    );
  }
  if (items.length === 0) {
    return <EmptyState icon={FileQuestion} title="These questions are no longer available" body="They may have been updated. Start a fresh drill from Training." action={<Button onClick={onFinish}>Finish session</Button>} />;
  }
  if (finished) return <SetSummary stored={stored} items={items.map((i) => i.questionId)} onFinish={onFinish} />;

  const answered = Object.keys(stored.progress.results).length;

  return (
    <div>
      <div className="mb-5 flex items-center gap-3">
        <span className="shrink-0 text-[13px] font-semibold tabular-nums text-muted">
          {Math.min(index + 1, items.length)} / {items.length}
        </span>
        <ProgressBar value={answered / items.length} className="flex-1" label={`${answered} of ${items.length} answered`} />
        <button type="button" onClick={() => setReportOpen(true)} className="grid size-9 shrink-0 place-items-center rounded-full text-faint transition hover:bg-fill hover:text-ink" aria-label="Report a problem with this question">
          <Flag className="size-4" aria-hidden />
        </button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={item.questionId}
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={{ duration: DURATION.base, ease: EASE_STANDARD }}
        >
          {question ? <QuestionView question={question} seed={item.seed} number={index + 1} responses={responses} onResponse={setResponse} stage={stage} result={result} /> : null}
        </motion.div>
      </AnimatePresence>

      {result ? (
        <motion.p
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className={cn('mt-5 rounded-2xl px-4 py-3 text-[14px] font-semibold', result.marksAwarded === result.maxMarks ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-fill text-ink')}
          role="status"
        >
          {result.marksAwarded}/{result.maxMarks} {result.maxMarks === 1 ? 'mark' : 'marks'}
          {result.xp > 0 ? <span className="ml-2 font-medium text-muted">+{result.xp} XP</span> : null}
        </motion.p>
      ) : null}
      {saveError ? (
        <p className="mt-4 text-[13px] text-red-500" role="alert">
          {saveError}
        </p>
      ) : null}

      <div className="sticky bottom-0 -mx-1 mt-6 flex items-center gap-2 bg-canvas/90 px-1 py-3 backdrop-blur">
        {stage === 'answer' ? (
          <Button variant="ghost" onClick={skip}>
            Skip
          </Button>
        ) : null}
        <Button variant="ghost" onClick={endEarly}>
          End set
        </Button>
        <span className="flex-1" />
        <Button variant="primary" size="lg" disabled={primary.disabled || busy} onClick={primary.run} icon={stage === 'done' ? ChevronRight : undefined}>
          {busy ? 'Saving…' : saveError && stage !== 'done' ? 'Try again' : primary.label}
        </Button>
      </div>

      <ReportSheet open={reportOpen} onClose={() => setReportOpen(false)} onSend={async (reason, note) => {
        if (!question) return;
        try {
          const outcome = await reportQuestion(mode, question.id, reason, note);
          toast(outcome === 'demo' ? 'Reports are sent when you’re signed in.' : 'Thanks. This question will be checked.', 'success');
          setReportOpen(false);
        } catch {
          toast('The report could not be sent. Try again later.', 'error');
        }
      }} />
    </div>
  );
}

function SetSummary({ stored, items, onFinish }: { stored: StoredSet; items: string[]; onFinish: () => void }) {
  const result = setResult(stored);
  const mock = stored.set.mode === 'mock';
  // A Match Sim is marked out of the whole paper (skipped questions score zero); other sets by what was answered.
  const ratio = (mock ? result?.paperRatio : result?.accuracy) ?? 0;
  const percent = Math.round(ratio * 100);
  const max = result ? (mock ? result.setMax ?? result.answeredMax : result.answeredMax) : 0;
  const grade = mock && result ? gradeForPaper(stored.set.subject, stored.set.paperCode, result.awarded, result.setMax) : null;
  const weak = weakTopics(stored).slice(0, 3);
  return (
    <div className="flex flex-col items-center py-4 text-center">
      <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-faint">{mock ? 'Match Sim · StudyFit mock, not an official paper' : stored.set.title}</p>
      <p className="type-score mt-3 text-[72px] text-ink">
        <AnimatedNumber value={percent} fromZero />%
      </p>
      <p className="mt-2 text-[15px] text-muted">
        {result?.awarded ?? 0}/{max} marks · {result?.answered ?? 0} of {items.length} answered
        {result && result.xp > 0 ? ` · +${result.xp} XP` : ''}
      </p>
      {mock ? (
        <p className="mt-1 text-[13px] text-faint">{grade ? `Estimated grade ${grade} · an estimate, not an official result` : 'Grade estimates need a full-length paper'}</p>
      ) : null}
      <ul className="mt-6 flex flex-wrap justify-center gap-2" aria-label="Your marks by question">
        {items.map((id, i) => {
          const r = stored.progress.results[id];
          const full = r && r.marksAwarded === r.maxMarks;
          const none = r && r.marksAwarded === 0;
          return (
            <li
              key={id}
              title={r ? `Question ${i + 1}: ${r.marksAwarded}/${r.maxMarks}` : `Question ${i + 1}: skipped`}
              className={cn(
                'grid size-9 place-items-center rounded-full text-[12px] font-semibold',
                !r && 'bg-fill text-faint',
                full && 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
                r && !full && !none && 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
                none && 'bg-red-500/10 text-red-500',
              )}
            >
              {!r ? <Minus className="size-3.5" aria-hidden /> : full ? <Check className="size-4" aria-hidden /> : none ? <X className="size-4" aria-hidden /> : i + 1}
            </li>
          );
        })}
      </ul>
      {weak.length > 0 ? (
        <div className="mt-6 w-full max-w-sm rounded-2xl border border-hairline bg-fill p-4 text-left">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <Target className="size-3.5 text-brand" aria-hidden /> Work on next
          </p>
          <ul className="mt-2 space-y-1.5">
            {weak.map((w) => (
              <li key={w.topicId} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate text-ink">{topicLabel(w.topicId)}</span>
                <span className="shrink-0 tabular-nums text-muted">
                  {w.awarded}/{w.max}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {result && result.awarded < result.answeredMax ? (
        <p className="mt-5 flex items-center gap-1.5 text-[13px] text-muted">
          <RotateCcw className="size-3.5" aria-hidden /> Questions you dropped marks on come back in your Redo list.
        </p>
      ) : null}
      <Button variant="brand" size="lg" className="mt-7 w-full max-w-xs" onClick={onFinish}>
        Finish session
      </Button>
    </div>
  );
}

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'wrong_answer', label: 'The answer is wrong' },
  { value: 'unclear', label: 'The question is unclear' },
  { value: 'typo', label: 'There’s a typo' },
  { value: 'diagram', label: 'The diagram has a problem' },
  { value: 'other', label: 'Something else' },
];

function ReportSheet({ open, onClose, onSend }: { open: boolean; onClose: () => void; onSend: (reason: ReportReason, note: string) => Promise<void> }) {
  const [reason, setReason] = useState<ReportReason>('wrong_answer');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (open) {
      setReason('wrong_answer');
      setNote('');
    }
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Report a problem"
      description="Questions with several reports are taken out of practice until they’re checked."
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={sending}
          onClick={async () => {
            setSending(true);
            await onSend(reason, note.trim());
            setSending(false);
          }}
        >
          {sending ? 'Sending…' : 'Send report'}
        </Button>
      }
    >
      <div role="radiogroup" aria-label="What's wrong?" className="space-y-2">
        {REASONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={reason === option.value}
            onClick={() => setReason(option.value)}
            className={cn('flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-[15px] transition', reason === option.value ? 'border-ink bg-ink/[0.06] text-ink' : 'border-hairline text-ink')}
          >
            {option.label}
            {reason === option.value ? <Check className="size-4" aria-hidden /> : null}
          </button>
        ))}
      </div>
      <textarea
        rows={3}
        value={note}
        onChange={(event) => setNote(event.target.value.slice(0, 500))}
        placeholder="Anything else? (optional)"
        aria-label="Details"
        className="mt-3 w-full rounded-xl border border-hairline bg-surface px-3 py-2.5 text-[14px] text-ink outline-none placeholder:text-faint focus:border-ink/40"
      />
    </Sheet>
  );
}
