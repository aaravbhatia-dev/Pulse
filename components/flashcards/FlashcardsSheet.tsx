'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Grid3x3, Layers, PenLine, Plus, Search, Share2, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Input } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { deckProgress, deleteDeck, dueDeck, dueDeckKey, saveDeck, type Deck, type DeckInput, type ReviewState } from '@/lib/flashcards';
import { SPRING } from '@/lib/motion';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import { CHAPTERS, getTopic, SUBJECTS } from '@/lib/syllabus';
import type { SubjectCode } from '@/lib/types';
import { DeckEditor } from './DeckEditor';
import { MatchGame } from './MatchGame';
import { useDecks } from './useDecks';

type StudyMode = 'flip' | 'write';

/**
 * The flashcard library (Training → Flashcards). Every syllabus topic has its own deck, grouped by
 * chapter; your own decks and squad decks sit above them. “Review due” gathers every due card in
 * the subject. Flip and Write run on the session engine (timer, Focus Lock, debrief); Match is a
 * quick timed game with a personal best.
 */
export function FlashcardsSheet({ open, onClose, subject: initialSubject, topicId }: { open: boolean; onClose: () => void; subject: SubjectCode; topicId?: string | null }) {
  const { data } = useStudyFitData();
  const { mode, actions } = useStudyFit();
  const toast = useToast();
  const { decks, reviews, error, reload } = useDecks(open);
  const subjects = data.profile.subjects.length > 0 ? data.profile.subjects : [initialSubject];
  const [subject, setSubject] = useState<SubjectCode>(initialSubject);
  const [editing, setEditing] = useState<Deck | 'new' | null>(null);
  const [matching, setMatching] = useState<Deck | null>(null);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) setSubject(initialSubject);
  }, [open, initialSubject]);

  const subjectDecks = useMemo(() => (decks ?? []).filter((d) => d.subject === subject), [decks, subject]);
  const ownDecks = useMemo(() => subjectDecks.filter((d) => !d.starter), [subjectDecks]);
  const byTopic = useMemo(() => new Map(subjectDecks.filter((d) => d.topicId).map((d) => [d.topicId as string, d])), [subjectDecks]);
  const due = useMemo(() => dueDeck(subjectDecks, reviews, subject), [subjectDecks, reviews, subject]);
  const focusDeck = topicId && getTopic(topicId)?.subject === subject ? byTopic.get(topicId) ?? null : null;

  // Open the chapter holding the current topic, else the first chapter with cards due.
  useEffect(() => {
    if (!open || decks === null) return;
    const chapters = CHAPTERS[subject];
    const withFocus = focusDeck ? chapters.find((c) => c.topics.some((t) => t.id === focusDeck.topicId)) : null;
    const withDue = chapters.find((c) => c.topics.some((t) => {
      const deck = byTopic.get(t.id);
      return deck ? deckProgress(deck, reviews).due > 0 : false;
    }));
    const first = withFocus ?? withDue ?? chapters[0];
    setExpanded(new Set(first ? [first.id] : []));
    setQuery('');
    // Only when the subject or the data first arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, subject, decks === null]);

  const start = (deck: Deck, studyMode: StudyMode) => {
    onClose();
    actions.startSession({
      subject: deck.subject,
      topicId: deck.topicId,
      intensity: 'warmup',
      minutes: studyMode === 'write' ? 20 : 10,
      title: `${deck.title} · Flashcards`,
      focusLock: false,
      content: { kind: 'flashcards', deckKey: deck.key, mode: studyMode, label: studyMode === 'write' ? 'Write mode' : 'Flashcards' },
    });
  };

  const reviewDue = () => {
    onClose();
    actions.startSession({
      subject,
      topicId: null,
      intensity: 'warmup',
      minutes: 10,
      title: `${SUBJECTS[subject].short} · Due cards`,
      focusLock: false,
      content: { kind: 'flashcards', deckKey: dueDeckKey(subject), mode: 'flip', label: 'Due cards' },
    });
  };

  const save = async (input: DeckInput, key?: string) => {
    await saveDeck(mode, input, key);
    toast(key ? 'Deck saved' : 'Deck created', 'success');
    reload();
  };

  const q = query.trim().toLowerCase();
  const chapters = CHAPTERS[subject]
    .map((chapter) => ({ chapter, topics: chapter.topics.filter((t) => byTopic.has(t.id) && (!q || `${t.number} ${t.title}`.toLowerCase().includes(q))) }))
    .filter((c) => c.topics.length > 0);
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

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
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-surface" />
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            {due.cards.length > 0 ? (
              <div className="flex items-center gap-3 rounded-[20px] border border-brand/30 bg-brand/[0.07] p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
                  <Sparkles className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-ink">
                    <span className="tabular-nums">{due.cards.length}</span> {due.cards.length === 1 ? 'card is' : 'cards are'} due
                  </p>
                  <p className="text-[12px] text-muted">From every {SUBJECTS[subject].short} topic you’ve started</p>
                </div>
                <Button variant="brand" size="sm" onClick={reviewDue}>
                  Review
                </Button>
              </div>
            ) : null}

            {focusDeck ? (
              <section aria-label="This topic">
                <h3 className="mb-1.5 px-1 text-[12px] font-semibold text-faint">This topic</h3>
                <DeckCard deck={focusDeck} reviews={reviews} onStart={start} onMatch={setMatching} />
              </section>
            ) : null}

            {ownDecks.length > 0 ? (
              <section aria-label="Your decks">
                <h3 className="mb-1.5 px-1 text-[12px] font-semibold text-faint">Your decks</h3>
                <ul className="space-y-3">
                  {ownDecks.map((deck) => (
                    <li key={deck.key}>
                      <DeckCard deck={deck} reviews={reviews} onStart={start} onMatch={setMatching} onEdit={deck.mine ? () => setEditing(deck) : undefined} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section aria-label="Topics">
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a topic" aria-label="Find a topic" className="pl-10" />
              </div>
              {chapters.length === 0 ? (
                <p className="py-6 text-center text-[14px] text-muted">{q ? 'No topic matches that search.' : `No ${SUBJECTS[subject].short} decks yet.`}</p>
              ) : (
                <ul className="space-y-2.5">
                  {chapters.map(({ chapter, topics }) => {
                    const isOpen = q !== '' || expanded.has(chapter.id);
                    const chapterDue = topics.reduce((sum, t) => sum + deckProgress(byTopic.get(t.id) as Deck, reviews).due, 0);
                    const cardCount = topics.reduce((sum, t) => sum + (byTopic.get(t.id)?.cards.length ?? 0), 0);
                    return (
                      <li key={chapter.id} className="overflow-hidden rounded-[20px] border border-hairline bg-surface">
                        <button
                          type="button"
                          onClick={() => toggle(chapter.id)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none transition-colors hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05]"
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl text-[13px] font-bold tabular-nums" style={{ backgroundColor: `${SUBJECTS[subject].color}22`, color: SUBJECTS[subject].color }}>
                            {chapter.number}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-semibold text-ink">{chapter.title}</span>
                            <span className="text-[12px] tabular-nums text-muted">
                              {topics.length} {topics.length === 1 ? 'topic' : 'topics'} · {cardCount} cards
                              {chapterDue > 0 ? <span className="font-semibold text-brand"> · {chapterDue} due</span> : null}
                            </span>
                          </span>
                          <ChevronDown className={cn('size-4 shrink-0 text-faint transition-transform', isOpen && 'rotate-180')} aria-hidden />
                        </button>
                        <AnimatePresence initial={false}>
                          {isOpen ? (
                            <motion.ul
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={SPRING.smooth}
                              className="border-t border-hairline [&>*+*]:border-t [&>*+*]:border-hairline"
                            >
                              {topics.map((topic) => (
                                <li key={topic.id}>
                                  <TopicRow deck={byTopic.get(topic.id) as Deck} reviews={reviews} current={topic.id === focusDeck?.topicId} onStart={start} onMatch={setMatching} />
                                </li>
                              ))}
                            </motion.ul>
                          ) : null}
                        </AnimatePresence>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
        <Button variant="secondary" icon={Plus} className="mt-5 w-full" onClick={() => setEditing('new')}>
          New deck
        </Button>
        <p className="mt-3 text-center text-[12px] text-faint">StudyFit topic decks are original revision cards. Reviews earn 1 XP for every 5 cards, up to 20 XP a day.</p>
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

function progressText(deck: Deck, reviews: ReadonlyMap<string, ReviewState>) {
  const p = deckProgress(deck, reviews);
  return (
    <>
      {deck.cards.length} cards · {p.due > 0 ? <span className="font-semibold text-brand">{p.due} due</span> : 'none due'} · {p.fresh} new
    </>
  );
}

function StudyButtons({ deck, reviews, onStart, onMatch }: { deck: Deck; reviews: ReadonlyMap<string, ReviewState>; onStart: (deck: Deck, mode: StudyMode) => void; onMatch: (deck: Deck) => void }) {
  const p = deckProgress(deck, reviews);
  return (
    <div className="grid grid-cols-3 gap-2">
      <Button variant={p.due + p.fresh > 0 ? 'brand' : 'secondary'} size="sm" onClick={() => onStart(deck, 'flip')} disabled={deck.cards.length === 0}>
        Study
      </Button>
      <Button variant="secondary" size="sm" onClick={() => onStart(deck, 'write')} disabled={deck.cards.length === 0}>
        Write
      </Button>
      <Button variant="secondary" size="sm" icon={Grid3x3} onClick={() => onMatch(deck)} disabled={deck.cards.length < 6}>
        Match
      </Button>
    </div>
  );
}

/** A full deck card: your decks, squad decks and the current topic. */
function DeckCard({ deck, reviews, onStart, onMatch, onEdit }: { deck: Deck; reviews: ReadonlyMap<string, ReviewState>; onStart: (deck: Deck, mode: StudyMode) => void; onMatch: (deck: Deck) => void; onEdit?: () => void }) {
  return (
    <div className="rounded-[20px] border border-hairline bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: `${SUBJECTS[deck.subject].color}22`, color: SUBJECTS[deck.subject].color }}>
          <Layers className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-[16px] font-semibold text-ink">{deck.title}</h4>
          <p className="mt-0.5 text-[12px] tabular-nums text-muted">
            {progressText(deck, reviews)}
            {!deck.starter && deck.visibility === 'squad' ? ' · Shared with your squad' : ''}
          </p>
        </div>
        {onEdit ? <Button variant="ghost" size="sm" icon={PenLine} aria-label={`Edit ${deck.title}`} onClick={onEdit} /> : null}
      </div>
      <div className="mt-3">
        <StudyButtons deck={deck} reviews={reviews} onStart={onStart} onMatch={onMatch} />
      </div>
    </div>
  );
}

/** One topic inside a chapter: tap to show the study buttons. */
function TopicRow({ deck, reviews, current, onStart, onMatch }: { deck: Deck; reviews: ReadonlyMap<string, ReviewState>; current: boolean; onStart: (deck: Deck, mode: StudyMode) => void; onMatch: (deck: Deck) => void }) {
  const [open, setOpen] = useState(current);
  return (
    <div className={cn(current && 'bg-brand/[0.05]')}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05]">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium text-ink">{deck.title}</span>
          <span className="text-[12px] tabular-nums text-muted">{progressText(deck, reviews)}</span>
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? (
        <div className="px-4 pb-3">
          <StudyButtons deck={deck} reviews={reviews} onStart={onStart} onMatch={onMatch} />
        </div>
      ) : null}
    </div>
  );
}

export function DeckShareNote({ shared }: { shared: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[12px]', shared ? 'text-mastery' : 'text-faint')}>
      <Share2 className="size-3" aria-hidden /> {shared ? 'Shared with squad' : 'Private'}
    </span>
  );
}
