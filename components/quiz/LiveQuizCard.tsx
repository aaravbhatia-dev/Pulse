'use client';

import { Gamepad2, LogIn, Timer, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useDecks } from '@/components/flashcards/useDecks';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import type { Deck } from '@/lib/flashcards';
import { createRoom, joinRoom, openRooms, quizFromDeck, type QuizQuestionWithAnswer, type QuizRoom } from '@/lib/quiz';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import { SUBJECTS } from '@/lib/syllabus';
import type { Squad } from '@/lib/types';
import { LiveQuizRoom, SoloSpeedDrill } from './QuizScreens';

type Picking = 'host' | 'solo' | null;

/** Squads → Live quiz: host a room for your squad, join one with a code, or play solo. */
export function LiveQuizCard({ squad }: { squad: Squad | null }) {
  const { mode } = useStudyFit();
  const { data } = useStudyFitData();
  const toast = useToast();
  const [picking, setPicking] = useState<Picking>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [solo, setSolo] = useState<{ deck: Deck; questions: QuizQuestionWithAnswer[] } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<QuizRoom[]>([]);
  const cloud = mode === 'cloud' && squad !== null;

  useEffect(() => {
    if (!cloud || !squad) return;
    let cancelled = false;
    const refresh = () => openRooms(squad.id).then((rooms) => !cancelled && setOpen(rooms)).catch(() => undefined);
    void refresh();
    const id = window.setInterval(refresh, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [cloud, squad, roomId]);

  const join = async (value: string) => {
    setBusy(true);
    try {
      setRoomId(await joinRoom(value));
      setCode('');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Couldn’t join.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const chooseDeck = async (deck: Deck) => {
    const questions = quizFromDeck(deck, 10);
    if (questions.length < 3) return toast('That deck needs at least 4 cards.', 'default');
    const purpose = picking;
    setPicking(null);
    if (purpose === 'solo' || !squad) {
      setSolo({ deck, questions });
      return;
    }
    setBusy(true);
    try {
      const room = await createRoom(squad.id, `${deck.title} quiz`, deck.subject, questions);
      setRoomId(room.roomId);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Couldn’t create the room.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader icon={Gamepad2} iconColor="#8B5CF6" eyebrow="Live quiz" title={cloud ? 'Quiz your squad' : 'Speed Drill'} />
        {open.filter((r) => r.id !== roomId).length > 0 ? (
          <div className="mb-3 space-y-2">
            {open
              .filter((r) => r.id !== roomId)
              .map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-2xl border border-brand/30 bg-brand/[0.08] px-3.5 py-2.5">
                  <span className="relative flex size-2.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-60" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-brand" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{r.title}</span>
                  <Button size="sm" variant="brand" disabled={busy} onClick={() => void join(r.code)}>
                    Join
                  </Button>
                </div>
              ))}
          </div>
        ) : null}
        <p className="text-[14px] leading-relaxed text-muted">
          {cloud ? 'Ten questions from a flashcard deck, 15 seconds each. Faster right answers score more, and players earn leaderboard XP.' : mode === 'demo' ? 'Live rooms need a signed-in squad. Try a solo Speed Drill on any deck.' : 'Join a squad to host live quizzes. Solo Speed Drills work any time.'}
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {cloud ? (
            <Button variant="brand" icon={Zap} disabled={busy} onClick={() => setPicking('host')}>
              Host a quiz
            </Button>
          ) : null}
          <Button variant="secondary" icon={Timer} onClick={() => setPicking('solo')}>
            Solo Speed Drill
          </Button>
        </div>
        {cloud ? (
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim().length >= 4) void join(code);
            }}
          >
            <label className="sr-only" htmlFor="quiz-code">
              Quiz code
            </label>
            <input
              id="quiz-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              placeholder="Quiz code"
              autoComplete="off"
              className="h-11 min-w-0 flex-1 rounded-xl border border-hairline bg-fill px-3 font-semibold uppercase tracking-[0.2em] text-ink placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-faint focus:border-focus/60 focus:outline-none focus:ring-4 focus:ring-focus/15"
            />
            <Button type="submit" variant="secondary" icon={LogIn} disabled={busy || code.length < 6}>
              Join
            </Button>
          </form>
        ) : null}
      </Card>

      <DeckPickerSheet open={picking !== null} title={picking === 'host' ? 'Pick a deck for the quiz' : 'Pick a deck to drill'} subjects={data.profile.subjects} onClose={() => setPicking(null)} onPick={(deck) => void chooseDeck(deck)} />
      {roomId ? <LiveQuizRoom roomId={roomId} onClose={() => setRoomId(null)} /> : null}
      {solo ? <SoloSpeedDrill title={solo.deck.title} deckKey={solo.deck.key} questions={solo.questions} onClose={() => setSolo(null)} /> : null}
    </>
  );
}

function DeckPickerSheet({ open, title, subjects, onClose, onPick }: { open: boolean; title: string; subjects: string[]; onClose: () => void; onPick: (deck: Deck) => void }) {
  const { decks } = useDecks(open);
  const list = useMemo(() => (decks ?? []).filter((d) => d.cards.length >= 4 && (subjects.length === 0 || subjects.includes(d.subject))), [decks, subjects]);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {decks === null ? (
        <div className="h-40 animate-pulse rounded-2xl bg-surface" />
      ) : (
        <ul className="overflow-hidden rounded-[20px] border border-hairline bg-surface [&>*+*]:border-t [&>*+*]:border-hairline">
          {list.map((deck) => (
            <li key={deck.key}>
              <button type="button" onClick={() => onPick(deck)} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05]">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: SUBJECTS[deck.subject].color }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-ink">{deck.title}</span>
                  <span className="text-[12px] text-muted">
                    {SUBJECTS[deck.subject].short} · {deck.cards.length} cards
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
