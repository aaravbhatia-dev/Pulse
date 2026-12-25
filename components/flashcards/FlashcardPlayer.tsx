'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { dueDeck, GRADE_LABEL, highlightTerms, reviewCard, studyQueue, termsUsed, type Card, type Grade } from '@/lib/flashcards';
import { SPRING } from '@/lib/motion';
import { useStudyFit } from '@/lib/state/studyfit-store';
import type { SubjectCode } from '@/lib/types';
import { useDecks } from './useDecks';

const GRADE_STYLE: Record<Grade, string> = {
  1: 'bg-rag-red/15 text-rag-red',
  2: 'bg-wellness/15 text-wellness',
  3: 'bg-mastery/15 text-mastery',
  4: 'bg-focus/15 text-focus',
};

/**
 * One flashcard review inside the session shell. Flip: Space flips, 1–4 grade, swipe left for
 * Again and right for Good. Write: type an answer, then see the deck's key terms highlighted.
 */
export function FlashcardPlayer({ deckKey, mode, onFinish }: { deckKey: string; mode: 'flip' | 'write'; onFinish: () => void }) {
  const { mode: dataMode } = useStudyFit();
  const toast = useToast();
  const reduced = useReducedMotion();
  const { decks, reviews, error, setReviews } = useDecks();
  // "due:<subject>" is every due card in a subject (the library's Review button).
  const deck = useMemo(() => {
    if (!decks) return null;
    if (deckKey.startsWith('due:')) return dueDeck(decks, reviews, deckKey.slice(4) as SubjectCode);
    return decks.find((d) => d.key === deckKey) ?? null;
  }, [decks, deckKey, reviews]);
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [tally, setTally] = useState<Record<Grade, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const [xp, setXp] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Build the queue once, when the deck first loads.
  useEffect(() => {
    if (deck && queue === null) setQueue(studyQueue(deck, reviews, deck.key.startsWith('due:') ? 0 : 15).slice(0, 60));
  }, [deck, queue, reviews]);

  const card = queue?.[index] ?? null;
  const done = queue !== null && index >= queue.length;

  const grade = useCallback(
    async (g: Grade) => {
      if (!card || busy || !flipped) return;
      setBusy(true);
      try {
        const result = await reviewCard(dataMode, card.key, g, reviews.get(card.key));
        setReviews((prev) => new Map(prev).set(card.key, result.state));
        setXp((n) => n + result.xpAwarded);
        setTally((t) => ({ ...t, [g]: t[g] + 1 }));
        // "Again" cards come back at the end of this session.
        if (g === 1) setQueue((q) => (q ? [...q, card] : q));
        setIndex((i) => i + 1);
        setFlipped(false);
        setAnswer('');
      } catch {
        toast('Couldn’t save that review. Check your connection.', 'default');
      } finally {
        setBusy(false);
      }
    },
    [busy, card, dataMode, flipped, reviews, setReviews, toast],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
      if (event.key === ' ') {
        event.preventDefault();
        setFlipped((f) => !f);
      } else if (['1', '2', '3', '4'].includes(event.key)) {
        void grade(Number(event.key) as Grade);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [grade]);

  useEffect(() => {
    if (mode === 'write' && !flipped) inputRef.current?.focus();
  }, [mode, flipped, index]);

  const used = useMemo(() => (card && mode === 'write' && flipped ? termsUsed(answer, card.keyTerms) : []), [answer, card, flipped, mode]);

  if (error) return <p className="py-16 text-center text-[15px] text-muted">The deck didn’t load. Check your connection, then try again.</p>;
  if (!deck || queue === null) return <p className="py-16 text-center text-[15px] text-muted">Shuffling the deck…</p>;

  if (queue.length === 0 || done) {
    const reviewed = tally[1] + tally[2] + tally[3] + tally[4];
    return (
      <div className="mx-auto max-w-md py-10 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-mastery/15 text-mastery">
          <Check className="size-7" strokeWidth={2.5} aria-hidden />
        </span>
        <h2 className="type-title mt-5 text-[34px] text-ink">{reviewed > 0 ? 'Deck done' : 'Nothing due'}</h2>
        <p className="mt-2 text-[15px] text-muted">
          {reviewed > 0 ? `${reviewed} reviews. ${tally[1] > 0 ? `${tally[1]} went back in the pile.` : 'Clean run.'}${xp > 0 ? ` +${xp} XP.` : ''}` : 'Every card in this deck is scheduled for later. Come back tomorrow.'}
        </p>
        <Button variant="brand" size="lg" className="mt-8 w-full" onClick={onFinish}>
          Finish session
        </Button>
      </div>
    );
  }

  const progress = `${Math.min(index + 1, queue.length)} of ${queue.length}`;
  const card3d = (
    <motion.button
      type="button"
      onClick={() => (mode === 'flip' || flipped ? setFlipped((f) => !f) : undefined)}
      drag={mode === 'flip' && flipped && !reduced ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.6}
      onDragEnd={(_, info) => {
        if (info.offset.x > 110) void grade(3);
        else if (info.offset.x < -110) void grade(1);
      }}
      aria-label={flipped ? `Answer: ${card!.back}` : `Question: ${card!.front}. Press Space to flip.`}
      className="relative block h-[320px] w-full outline-none [perspective:1200px] focus-visible:ring-2 focus-visible:ring-focus/60 sm:h-[360px]"
    >
      <motion.div
        className="relative size-full [transform-style:preserve-3d]"
        animate={reduced ? undefined : { rotateY: flipped ? 180 : 0 }}
        transition={SPRING.smooth}
      >
        <Face hidden={reduced ? flipped : false} className="bg-surface">
          <p className="text-[13px] text-faint">{deck.title}</p>
          <p className="type-title mt-4 text-balance text-[32px] text-ink sm:text-[38px]">{card!.front}</p>
          <p className="mt-6 text-[13px] text-faint">{mode === 'flip' ? 'Tap or press Space to flip' : 'Type your answer below'}</p>
        </Face>
        <Face hidden={reduced ? !flipped : false} back={!reduced} className="bg-elevated">
          <p className="text-[13px] text-faint">{card!.front}</p>
          <p className="mt-4 text-balance text-[20px] leading-snug text-ink sm:text-[22px]">
            {highlightTerms(card!.back, card!.keyTerms).map((part, i) => (
              <span key={i} className={part.hit ? 'font-semibold text-mastery' : undefined}>
                {part.text}
              </span>
            ))}
          </p>
        </Face>
      </motion.div>
    </motion.button>
  );

  return (
    <div className="mx-auto max-w-xl pb-8">
      <div className="mb-3 flex items-center justify-between text-[13px] text-muted">
        <span className="tabular-nums">{progress}</span>
        <span>{mode === 'flip' ? 'Flip' : 'Write'} mode</span>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={`${card!.key}-${index}`} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.18 }}>
          {card3d}
        </motion.div>
      </AnimatePresence>

      {mode === 'write' && !flipped ? (
        <div className="mt-4">
          <label htmlFor="card-answer" className="sr-only">
            Your answer
          </label>
          <textarea
            id="card-answer"
            ref={inputRef}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={3}
            placeholder="Write it from memory"
            className="w-full rounded-2xl border border-hairline bg-fill p-4 text-base text-ink placeholder:text-faint focus:border-focus/60 focus:outline-none focus:ring-4 focus:ring-focus/15"
          />
          <Button variant="primary" size="lg" className="mt-3 w-full" onClick={() => setFlipped(true)}>
            Check
          </Button>
        </div>
      ) : null}

      {mode === 'write' && flipped && card!.keyTerms.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-hairline bg-surface p-4">
          <p className="text-[13px] text-muted">Key terms in your answer</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {used.map(({ term, used: hit }) => (
              <span key={term} className={cn('rounded-full px-2.5 py-1 text-[13px]', hit ? 'bg-mastery/15 font-medium text-mastery' : 'bg-ink/[0.06] text-faint line-through')}>
                {term}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[12px] text-faint">Key terms come from the deck, not an official mark scheme.</p>
        </div>
      ) : null}

      {flipped ? (
        <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="How well did you know it?">
          {([1, 2, 3, 4] as Grade[]).map((g) => (
            <button
              key={g}
              type="button"
              disabled={busy}
              onClick={() => void grade(g)}
              className={cn('flex h-14 flex-col items-center justify-center rounded-2xl text-[14px] font-semibold outline-none transition active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-focus/60 disabled:opacity-50', GRADE_STYLE[g])}
            >
              {GRADE_LABEL[g]}
              <span className="text-[11px] font-medium opacity-70">{g}</span>
            </button>
          ))}
        </div>
      ) : mode === 'flip' ? (
        <Button variant="secondary" size="lg" icon={RotateCcw} className="mt-4 w-full" onClick={() => setFlipped(true)}>
          Flip
        </Button>
      ) : null}
      {flipped && mode === 'flip' ? <p className="mt-3 text-center text-[12px] text-faint">Swipe left for Again, right for Good.</p> : null}
    </div>
  );
}

function Face({ children, back, hidden, className }: { children: ReactNode; back?: boolean; hidden?: boolean; className?: string }) {
  if (hidden) return null;
  return (
    <div
      className={cn('absolute inset-0 flex flex-col items-center justify-center rounded-[28px] border border-hairline p-7 text-center [backface-visibility:hidden]', className)}
      style={back ? { transform: 'rotateY(180deg)' } : undefined}
    >
      {children}
    </div>
  );
}
