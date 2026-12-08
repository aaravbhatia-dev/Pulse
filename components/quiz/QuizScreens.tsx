'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Crown, Flame, Shield, Target, X, Zap, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { advanceRoom, fetchRoom, QUESTION_SECONDS, revealAnswer, speedPoints, submitAnswer, watchRoom, type QuizPlayer, type QuizQuestion, type QuizQuestionWithAnswer, type QuizRoom } from '@/lib/quiz';
import { SPRING } from '@/lib/motion';
import { useStudyFit } from '@/lib/state/studyfit-store';

// StudyFit's own answer marks — Ring/Flame/Bolt/Shield — extend the rings motif
// instead of reusing a third party's shape-and-colour answer-tile system.
const TILES: { color: string; icon: LucideIcon; name: string }[] = [
  { color: '#3B82F6', icon: Target, name: 'Ring' },
  { color: '#10B981', icon: Flame, name: 'Flame' },
  { color: '#F59E0B', icon: Zap, name: 'Bolt' },
  { color: '#FF5A36', icon: Shield, name: 'Shield' },
];

function useNow(active: boolean, every = 100): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(id);
  }, [active, every]);
  return now;
}

function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-canvas" role="dialog" aria-modal="true" aria-label={title}>
      <header className="flex items-center gap-3 px-5 pb-2 pt-[max(env(safe-area-inset-top),1rem)]">
        <p className="min-w-0 flex-1 truncate text-[14px] font-medium text-muted">{title}</p>
        <Button variant="ghost" size="icon" icon={X} aria-label="Leave quiz" onClick={onClose} />
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">{children}</div>
    </div>
  );
}

/** One question: prompt, a 15-second bar and four colour-and-shape tiles. */
function QuestionStage({ question, index, total, startedAt, now, picked, reveal, onPick }: { question: QuizQuestion; index: number; total: number; startedAt: number; now: number; picked: number | null; reveal: number | null; onPick: (choice: number) => void }) {
  const left = Math.max(0, QUESTION_SECONDS - (now - startedAt) / 1000);
  const closed = picked !== null || left <= 0 || reveal !== null;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
      <div className="flex items-center justify-between text-[13px] text-muted">
        <span className="tabular-nums">
          Question {index + 1} of {total}
        </span>
        <span className="type-score text-[28px] text-ink">{Math.ceil(left)}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/10" aria-hidden>
        <div className="h-2 rounded-full bg-brand" style={{ width: `${(left / QUESTION_SECONDS) * 100}%`, transition: 'width 100ms linear' }} />
      </div>
      <h2 className="type-title mt-8 text-balance text-center text-[30px] text-ink sm:text-[40px]">{question.prompt}</h2>
      <div className="mt-auto grid grid-cols-1 gap-2.5 pt-8 sm:grid-cols-2" role="group" aria-label="Answers">
        {question.options.map((option, i) => {
          const tile = TILES[i % 4];
          const Icon = tile.icon;
          const isRight = reveal === i;
          const isMine = picked === i;
          const dim = reveal !== null ? !isRight : picked !== null && !isMine;
          return (
            <motion.button
              key={i}
              type="button"
              disabled={closed}
              onClick={() => onPick(i)}
              whileTap={closed ? undefined : { scale: 0.97 }}
              animate={{ opacity: dim ? 0.35 : 1 }}
              aria-label={`${tile.name}: ${option}${isRight ? ' (correct)' : ''}`}
              className={cn('flex min-h-[72px] items-center gap-3 rounded-2xl px-4 py-3 text-left text-[16px] font-semibold text-white outline-none focus-visible:ring-4 focus-visible:ring-white/50', isMine && 'ring-4 ring-white/70')}
              style={{ backgroundColor: tile.color }}
            >
              <Icon className="size-6 shrink-0" strokeWidth={2.5} aria-hidden />
              <span className="min-w-0 flex-1">{option}</span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

function Standings({ players, highlight }: { players: QuizPlayer[]; highlight: string | null }) {
  return (
    <ol className="mx-auto mt-6 w-full max-w-md space-y-2">
      {players.slice(0, 8).map((p, i) => (
        <motion.li layout key={p.userId} transition={SPRING.smooth} className={cn('flex items-center gap-3 rounded-2xl border px-4 py-2.5', p.userId === highlight ? 'border-brand/50 bg-brand/10' : 'border-hairline bg-surface')}>
          <span className="type-score w-6 text-[20px] text-faint">{i + 1}</span>
          <Avatar name={p.name} color={p.color} size={28} />
          <span className="min-w-0 flex-1 truncate text-[15px] text-ink">{p.name}</span>
          <span className="type-score text-[22px] text-ink">{p.score.toLocaleString()}</span>
        </motion.li>
      ))}
    </ol>
  );
}

function Podium({ players, me, note, onClose }: { players: QuizPlayer[]; me: string | null; note: string; onClose: () => void }) {
  const top = players.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean) as QuizPlayer[];
  const heights: Record<number, string> = { 0: 'h-40', 1: 'h-28', 2: 'h-20' };
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center text-center">
      <h2 className="type-title text-[40px] text-ink">Final standings</h2>
      <div className="mt-10 flex w-full items-end justify-center gap-3">
        {order.map((p) => {
          const rank = top.indexOf(p);
          return (
            <motion.div key={p.userId} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SPRING.gentle, delay: rank === 0 ? 0.5 : rank === 1 ? 0.25 : 0 }} className="flex w-28 flex-col items-center">
              {rank === 0 ? <Crown className="mb-1 size-6 text-wellness" aria-hidden /> : null}
              <Avatar name={p.name} color={p.color} size={rank === 0 ? 56 : 44} />
              <p className="mt-2 w-full truncate text-[14px] font-semibold text-ink">{p.name}</p>
              <p className="type-score text-[20px] text-muted">{p.score.toLocaleString()}</p>
              <div className={cn('mt-2 grid w-full place-items-center rounded-t-2xl', heights[rank], rank === 0 ? 'bg-wellness/25' : 'bg-ink/10')}>
                <span className="type-score text-[40px] text-ink">{rank + 1}</span>
              </div>
            </motion.div>
          );
        })}
      </div>
      {players.length > 3 ? <Standings players={players.slice(3)} highlight={me} /> : null}
      <p className="mt-6 text-[13px] text-muted">{note}</p>
      <Button variant="brand" size="lg" className="mt-6 w-full" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}

/** A live room: lobby with the code, questions in sync, standings, podium. */
export function LiveQuizRoom({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const { userId } = useStudyFit();
  const toast = useToast();
  const [state, setState] = useState<{ room: QuizRoom; players: QuizPlayer[] } | null>(null);
  const [picks, setPicks] = useState<Record<number, { choice: number; points: number; correct: boolean }>>({});
  const [reveals, setReveals] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const room = state?.room ?? null;
  const live = room?.status === 'live';
  const now = useNow(live);
  const isHost = room?.hostId === userId;

  const load = useCallback(() => {
    fetchRoom(roomId)
      .then((next) => next && setState(next))
      .catch(() => undefined);
  }, [roomId]);
  useEffect(() => {
    load();
    return watchRoom(roomId, load);
  }, [load, roomId]);

  const index = room?.currentIndex ?? -1;
  const startedAt = room?.questionStartedAt ? new Date(room.questionStartedAt).getTime() : 0;
  const timeUp = live && startedAt > 0 && now - startedAt > QUESTION_SECONDS * 1000 + 300;

  useEffect(() => {
    if (!room || !timeUp || reveals[index] !== undefined) return;
    revealAnswer(room.id, index).then((answer) => answer !== null && setReveals((r) => ({ ...r, [index]: answer })));
  }, [index, reveals, room, timeUp]);

  const pick = async (choice: number) => {
    if (!room || picks[index]) return;
    setPicks((p) => ({ ...p, [index]: { choice, points: 0, correct: false } }));
    try {
      const result = await submitAnswer(room.id, index, choice);
      setPicks((p) => ({ ...p, [index]: { choice, ...result } }));
    } catch {
      toast('Too late for that one.', 'default');
    }
  };

  const advance = async () => {
    if (!room) return;
    setBusy(true);
    try {
      await advanceRoom(room.id);
      load();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Couldn’t move on.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!state || !room) {
    return (
      <Shell title="Live quiz" onClose={onClose}>
        <p className="m-auto text-[15px] text-muted">Joining the room…</p>
      </Shell>
    );
  }

  if (room.status === 'lobby') {
    return (
      <Shell title={room.title} onClose={onClose}>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center text-center">
          <p className="text-[14px] text-muted">Squadmates join from Squads with this code</p>
          <p className="type-score mt-3 text-[72px] tracking-[0.12em] text-ink">{room.code}</p>
          <p className="mt-2 text-[13px] text-muted">
            {room.questions.length} questions · {QUESTION_SECONDS} seconds each · faster right answers score more
          </p>
          <Standings players={state.players} highlight={userId} />
          {isHost ? (
            <Button variant="brand" size="lg" className="mt-8 w-full" disabled={busy} onClick={() => void advance()}>
              Start quiz · {state.players.length} {state.players.length === 1 ? 'player' : 'players'}
            </Button>
          ) : (
            <p className="mt-8 text-[14px] text-muted">Waiting for the host to start…</p>
          )}
          {state.players.length < 2 ? <p className="mt-3 text-[12px] text-faint">Leaderboard XP needs at least 2 players.</p> : null}
        </div>
      </Shell>
    );
  }

  if (room.status === 'done') {
    return (
      <Shell title={room.title} onClose={onClose}>
        <Podium players={state.players} me={userId} onClose={onClose} note={state.players.length >= 2 ? 'Players earn 1 XP per 50 points (up to 60 a day). The host plays for fun.' : 'Solo rooms don’t earn leaderboard XP.'} />
      </Shell>
    );
  }

  const question = room.questions[index];
  const mine = picks[index];
  const reveal = reveals[index] ?? null;
  return (
    <Shell title={room.title} onClose={onClose}>
      {question ? <QuestionStage question={question} index={index} total={room.questions.length} startedAt={startedAt} now={now} picked={mine?.choice ?? null} reveal={reveal} onPick={(c) => void pick(c)} /> : null}
      <AnimatePresence>
        {reveal !== null ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto mt-6 w-full max-w-md text-center">
            <p className={cn('type-title text-[28px]', mine?.correct ? 'text-mastery' : 'text-muted')}>{mine ? (mine.correct ? `+${mine.points} points` : 'Not this time') : 'Time’s up'}</p>
            <Standings players={state.players} highlight={userId} />
            {isHost ? (
              <Button variant="brand" size="lg" className="mt-6 w-full" disabled={busy} onClick={() => void advance()}>
                {index + 1 < room.questions.length ? 'Next question' : 'See final standings'}
              </Button>
            ) : (
              <p className="mt-6 text-[14px] text-muted">Waiting for the host…</p>
            )}
          </motion.div>
        ) : mine ? (
          <p className="mx-auto mt-6 text-center text-[15px] text-muted">Locked in. Waiting for the clock…</p>
        ) : null}
      </AnimatePresence>
    </Shell>
  );
}

const SPEED_BEST_KEY = 'studyfit_speed_best_v1';

/** Solo Speed Drill: the same game on your own, no leaderboard XP. */
export function SoloSpeedDrill({ title, deckKey, questions, onClose }: { title: string; deckKey: string; questions: QuizQuestionWithAnswer[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [right, setRight] = useState(0);
  const done = index >= questions.length;
  const now = useNow(!done);
  const timer = useRef<number | null>(null);
  const question = questions[index];
  const timeUp = !done && picked === null && now - startedAt > QUESTION_SECONDS * 1000;
  const reveal = picked !== null || timeUp ? question?.answer ?? null : null;

  const next = useCallback(() => {
    setIndex((i) => i + 1);
    setPicked(null);
    setStartedAt(Date.now());
  }, []);

  useEffect(() => {
    if (reveal === null || done) return;
    timer.current = window.setTimeout(next, 1400);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [done, next, reveal]);

  const best = useMemo(() => {
    try {
      return (JSON.parse(window.localStorage.getItem(SPEED_BEST_KEY) ?? '{}') as Record<string, number>)[deckKey] ?? null;
    } catch {
      return null;
    }
  }, [deckKey]);
  useEffect(() => {
    if (!done) return;
    try {
      const all = JSON.parse(window.localStorage.getItem(SPEED_BEST_KEY) ?? '{}') as Record<string, number>;
      if (!all[deckKey] || score > all[deckKey]) {
        all[deckKey] = score;
        window.localStorage.setItem(SPEED_BEST_KEY, JSON.stringify(all));
      }
    } catch {
      // not remembered
    }
  }, [deckKey, done, score]);

  const pick = (choice: number) => {
    if (picked !== null || !question) return;
    setPicked(choice);
    const correct = choice === question.answer;
    if (correct) setRight((n) => n + 1);
    setScore((s) => s + speedPoints(correct, (Date.now() - startedAt) / 1000));
  };

  return (
    <Shell title={`Speed Drill · ${title}`} onClose={onClose}>
      {done ? (
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center text-center">
          <h2 className="type-title text-[40px] text-ink">{best === null || score > best ? 'New best' : 'Drill done'}</h2>
          <p className="type-score mt-6 text-[80px] text-ink">{score.toLocaleString()}</p>
          <p className="mt-2 text-[15px] text-muted">
            {right} of {questions.length} right{best !== null && score <= best ? ` · best ${best.toLocaleString()}` : ''}
          </p>
          <Button variant="brand" size="lg" className="mt-10 w-full" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : question ? (
        <>
          <QuestionStage question={question} index={index} total={questions.length} startedAt={startedAt} now={now} picked={picked} reveal={reveal} onPick={pick} />
          <p className="type-score mx-auto mt-5 text-[28px] text-ink">{score.toLocaleString()}</p>
        </>
      ) : null}
    </Shell>
  );
}
