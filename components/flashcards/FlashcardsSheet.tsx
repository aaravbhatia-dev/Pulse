'use client';

import { Grid3x3, Layers, PenLine, Plus, Share2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { deckProgress, deleteDeck, saveDeck, type Deck, type DeckInput } from '@/lib/flashcards';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import { SUBJECTS } from '@/lib/syllabus';
import type { SubjectCode } from '@/lib/types';
import { DeckEditor } from './DeckEditor';
import { MatchGame } from './MatchGame';
import { useDecks } from './useDecks';

/**
 * The flashcard library (Training → Flashcards): starter decks, your decks and decks your squads
 * share. Flip and Write run on the session engine (timer, Focus Lock, debrief); Match is a quick
 * timed game with a personal best.
 */
export function FlashcardsSheet({ open, onClose, subject: initialSubject }: { open: boolean; onClose: () => void; subject: SubjectCode }) {
  const { data } = useStudyFitData();
  const { mode, actions } = useStudyFit();
  const toast = useToast();
  const { decks, reviews, error, reload } = useDecks(open);
  const subjects = data.profile.subjects.length > 0 ? data.profile.subjects : [initialSubject];
  const [subject, setSubject] = useState<SubjectCode>(initialSubject);
  const [editing, setEditing] = useState<Deck | 'new' | null>(null);
  const [matching, setMatching] = useState<Deck | null>(null);

  const list = useMemo(() => (decks ?? []).filter((d) => d.subject === subject), [decks, subject]);

  const start = (deck: Deck, studyMode: 'flip' | 'write') => {
    onClose();
    actions.startSession({
      subject: deck.subject,
      topicId: null,
      intensity: 'warmup',
      minutes: studyMode === 'write' ? 20 : 10,
      title: `${deck.title} · Flashcards`,
      focusLock: false,
      content: { kind: 'flashcards', deckKey: deck.key, mode: studyMode, label: studyMode === 'write' ? 'Write mode' : 'Flashcards' },
    });
  };

  const save = async (input: DeckInput, key?: string) => {
    await saveDeck(mode, input, key);
    toast(key ? 'Deck saved' : 'Deck created', 'success');
    reload();
  };

  return (
    <>
      <Sheet open={open && editing === null && matching === null} onClose={onClose} title="Flashcards" width="lg">
        {subjects.length > 1 ? (
          <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Subject">
            {subjects.map((code) => (
              <Chip key={code} selected={code === subject} color={SUBJECTS[code].color} onClick={() => setSubject(code)}>
                {SUBJECTS[code].short}
              </Chip>
            ))}
          </div>
        ) : null}

        {error ? (
          <p className="py-10 text-center text-[14px] text-muted">Decks didn’t load. Check your connection.</p>
        ) : decks === null ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-surface" />
            ))}
          </div>
        ) : (
          <ul className="space-y-3">
            {list.map((deck) => {
              const p = deckProgress(deck, reviews);
              return (
                <li key={deck.key} className="rounded-[20px] border border-hairline bg-surface p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: `${SUBJECTS[deck.subject].color}22`, color: SUBJECTS[deck.subject].color }}>
                      <Layers className="size-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[16px] font-semibold text-ink">{deck.title}</h3>
                      <p className="mt-0.5 text-[12px] tabular-nums text-muted">
                        {deck.cards.length} cards · {p.due > 0 ? <span className="font-semibold text-brand">{p.due} due</span> : 'none due'} · {p.fresh} new
                        {deck.starter ? ' · Starter deck, check against your textbook' : deck.visibility === 'squad' ? ' · Shared with your squad' : ''}
                      </p>
                    </div>
                    {deck.mine ? (
                      <Button variant="ghost" size="sm" icon={PenLine} aria-label={`Edit ${deck.title}`} onClick={() => setEditing(deck)} />
                    ) : null}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <Button variant={p.due + p.fresh > 0 ? 'brand' : 'secondary'} size="sm" onClick={() => start(deck, 'flip')} disabled={deck.cards.length === 0}>
                      Study
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => start(deck, 'write')} disabled={deck.cards.length === 0}>
                      Write
                    </Button>
                    <Button variant="secondary" size="sm" icon={Grid3x3} onClick={() => setMatching(deck)} disabled={deck.cards.length < 6}>
                      Match
                    </Button>
                  </div>
                </li>
              );
            })}
            {list.length === 0 ? <p className="py-6 text-center text-[14px] text-muted">No decks for {SUBJECTS[subject].short} yet. Make the first one.</p> : null}
          </ul>
        )}
        <Button variant="secondary" icon={Plus} className="mt-4 w-full" onClick={() => setEditing('new')}>
          New deck
        </Button>
        <p className="mt-3 text-center text-[12px] text-faint">Reviews earn 1 XP for every 5 cards, up to 20 XP a day.</p>
      </Sheet>

      <DeckEditor
        open={open && editing !== null}
        deck={editing === 'new' ? null : editing}
        subject={subject}
        onClose={() => setEditing(null)}
        onSave={async (input) => {
          await save(input, editing && editing !== 'new' ? editing.key : undefined);
          setEditing(null);
        }}
        extra={
          editing && editing !== 'new' ? (
            <ConfirmButton
              label="Delete deck"
              icon={Trash2}
              confirmLabel="Delete for good?"
              onConfirm={() => {
                deleteDeck(mode, editing.key)
                  .then(() => {
                    toast('Deck deleted', 'default');
                    setEditing(null);
                    reload();
                  })
                  .catch(() => toast('Couldn’t delete the deck.', 'error'));
              }}
            />
          ) : null
        }
      />

      {matching ? <MatchGame deck={matching} onClose={() => setMatching(null)} /> : null}
    </>
  );
}

export function DeckShareNote({ shared }: { shared: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[12px]', shared ? 'text-mastery' : 'text-faint')}>
      <Share2 className="size-3" aria-hidden /> {shared ? 'Shared with squad' : 'Private'}
    </span>
  );
}
