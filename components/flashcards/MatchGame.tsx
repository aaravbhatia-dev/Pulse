'use client';

import { motion } from 'framer-motion';
import { Trophy, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { getBest, saveBest, type Deck } from '@/lib/flashcards';
import { useStudyFit } from '@/lib/state/studyfit-store';

interface Tile {
  id: string;
  pair: number;
  text: string;
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const fmt = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Match: six pairs on a 6×2 grid, against the clock. Personal best per deck. */
export function MatchGame({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const { mode, userId } = useStudyFit();
  const [round, setRound] = useState(0);
  const tiles = useMemo<Tile[]>(() => {
    const picked = shuffle(deck.cards).slice(0, 6);
    return shuffle(picked.flatMap((card, pair) => [
      { id: `${pair}f`, pair, text: card.front },
      { id: `${pair}b`, pair, text: card.back.length > 70 ? `${card.back.slice(0, 67)}…` : card.back },
    ]));
    // A new shuffle each round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, round]);
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<Tile | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [start, setStart] = useState(() => performance.now());
  const [elapsed, setElapsed] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [newBest, setNewBest] = useState(false);
  const done = matched.size === 6;
  const frame = useRef<number>(0);

  useEffect(() => {
    getBest(mode, deck.key).then(setBest).catch(() => undefined);
  }, [deck.key, mode]);

  useEffect(() => {
    if (done) return;
    const tick = () => {
      setElapsed(performance.now() - start);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [done, start]);

  useEffect(() => {
    if (!done) return;
    const total = performance.now() - start;
    setElapsed(total);
    saveBest(mode, userId, deck.key, total)
      .then((isBest) => {
        if (isBest) {
          setNewBest(true);
          setBest(total);
        }
      })
      .catch(() => undefined);
    // Only when the round completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const pick = (tile: Tile) => {
    if (matched.has(tile.pair) || done) return;
    if (!selected) return setSelected(tile);
    if (selected.id === tile.id) return setSelected(null);
    if (selected.pair === tile.pair) {
      setMatched((m) => new Set(m).add(tile.pair));
      setSelected(null);
    } else {
      setWrong(tile.id);
      setSelected(null);
      setStart((s) => s - 1000); // a miss costs a second
      window.setTimeout(() => setWrong(null), 350);
    }
  };

  const again = () => {
    setRound((r) => r + 1);
    setMatched(new Set());
    setSelected(null);
    setNewBest(false);
    setStart(performance.now());
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-canvas" role="dialog" aria-modal="true" aria-label={`Match: ${deck.title}`}>
      <header className="flex items-center gap-3 px-5 pb-2 pt-[max(env(safe-area-inset-top),1rem)]">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] text-muted">Match · {deck.title}</p>
          <p className="type-score text-[40px] text-ink" aria-live="off">
            {fmt(elapsed)}
          </p>
        </div>
        {best !== null ? <span className="text-[13px] tabular-nums text-muted">Best {fmt(best)}</span> : null}
        <Button variant="ghost" size="icon" icon={X} aria-label="Close" onClick={onClose} />
      </header>
      {done ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cn('grid size-16 place-items-center rounded-full', newBest ? 'bg-wellness/20 text-wellness' : 'bg-mastery/15 text-mastery')}>
            <Trophy className="size-8" aria-hidden />
          </motion.span>
          <h2 className="type-title mt-5 text-[36px] text-ink">{newBest ? 'New personal best' : 'All matched'}</h2>
          <p className="mt-2 text-[15px] text-muted">{fmt(elapsed)}{best !== null && !newBest ? ` (best ${fmt(best)})` : ''}. Misses add a second.</p>
          <div className="mt-8 flex w-full max-w-xs gap-2">
            <Button variant="secondary" className="flex-1" onClick={onClose}>
              Done
            </Button>
            <Button variant="brand" className="flex-1" onClick={again}>
              Play again
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid flex-1 grid-cols-3 content-center gap-2.5 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] sm:mx-auto sm:max-w-3xl sm:grid-cols-4">
          {tiles.map((tile) => {
            const isMatched = matched.has(tile.pair);
            return (
              <motion.button
                key={`${round}-${tile.id}`}
                type="button"
                onClick={() => pick(tile)}
                disabled={isMatched}
                animate={wrong === tile.id ? { x: [0, -6, 6, -4, 0] } : isMatched ? { opacity: 0, scale: 0.9 } : { opacity: 1, scale: 1 }}
                transition={{ duration: 0.3 }}
                className={cn(
                  'flex min-h-[92px] items-center justify-center rounded-2xl border p-3 text-center text-[14px] leading-snug outline-none focus-visible:ring-2 focus-visible:ring-focus/60',
                  selected?.id === tile.id ? 'border-focus bg-focus/15 text-ink' : 'border-hairline bg-surface text-ink',
                )}
              >
                {tile.text}
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
}
