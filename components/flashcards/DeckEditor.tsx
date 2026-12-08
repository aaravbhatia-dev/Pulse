'use client';

import { Plus, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import type { Deck, DeckInput } from '@/lib/flashcards';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import { useSquads } from '@/lib/state/squad-store';
import { SUBJECTS } from '@/lib/syllabus';
import type { SubjectCode } from '@/lib/types';

interface DraftCard {
  front: string;
  back: string;
  terms: string;
}

const blank = (): DraftCard => ({ front: '', back: '', terms: '' });
const field = 'w-full rounded-xl border border-hairline bg-fill px-3 py-2.5 text-base text-ink placeholder:text-faint focus:border-focus/60 focus:outline-none focus:ring-4 focus:ring-focus/15 sm:text-[15px]';

/** Create, edit or duplicate a deck. Key terms are what Write mode highlights. */
export function DeckEditor({ open, deck, subject, onClose, onSave, extra }: { open: boolean; deck: Deck | null; subject: SubjectCode; onClose: () => void; onSave: (input: DeckInput) => Promise<void>; extra?: ReactNode }) {
  const { mode } = useStudyFit();
  const { data } = useStudyFitData();
  const squads = useSquads();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [deckSubject, setDeckSubject] = useState<SubjectCode>(subject);
  const [squadId, setSquadId] = useState<string>('');
  const [cards, setCards] = useState<DraftCard[]>([blank(), blank(), blank()]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(deck?.title ?? '');
    setDeckSubject(deck?.subject ?? subject);
    setSquadId(deck?.visibility === 'squad' ? deck.squadId ?? '' : '');
    setCards(deck && deck.cards.length > 0 ? deck.cards.map((c) => ({ front: c.front, back: c.back, terms: c.keyTerms.join(', ') })) : [blank(), blank(), blank()]);
  }, [open, deck, subject]);

  const filled = cards.filter((c) => c.front.trim() && c.back.trim()).length;
  const subjects = data.profile.subjects.length > 0 ? data.profile.subjects : [subject];

  const submit = async () => {
    setBusy(true);
    try {
      await onSave({
        subject: deckSubject,
        title,
        visibility: squadId ? 'squad' : 'private',
        squadId: squadId || null,
        cards: cards.map((c) => ({ front: c.front, back: c.back, keyTerms: c.terms.split(',') })),
      });
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Couldn’t save the deck.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={deck ? 'Edit deck' : 'New deck'}
      width="lg"
      footer={
        <div className="flex items-center gap-2">
          {extra}
          <span className="flex-1" />
          <Button variant="primary" disabled={busy || filled === 0 || !title.trim()} onClick={() => void submit()}>
            {busy ? 'Saving…' : `Save ${filled} ${filled === 1 ? 'card' : 'cards'}`}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-muted">Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="e.g. Organic chemistry reactions" className={field} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-[13px] font-medium text-muted">Subject</span>
            <select value={deckSubject} onChange={(e) => setDeckSubject(e.target.value as SubjectCode)} className={field}>
              {subjects.map((code) => (
                <option key={code} value={code}>
                  {SUBJECTS[code].short}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-medium text-muted">Who can see it</span>
            <select value={squadId} onChange={(e) => setSquadId(e.target.value)} className={field} disabled={mode === 'demo' || squads.squads.length === 0}>
              <option value="">Only me</option>
              {squads.squads.map((s) => (
                <option key={s.id} value={s.id}>
                  Squad: {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <ol className="mt-5 space-y-3">
        {cards.map((card, i) => (
          <li key={i} className="rounded-2xl border border-hairline bg-surface p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-semibold tabular-nums text-faint">Card {i + 1}</span>
              <button type="button" aria-label={`Remove card ${i + 1}`} onClick={() => setCards((list) => list.filter((_, j) => j !== i))} className="grid size-7 place-items-center rounded-full text-faint hover:text-ink">
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input aria-label={`Card ${i + 1} front`} value={card.front} maxLength={500} onChange={(e) => setCards((list) => list.map((c, j) => (j === i ? { ...c, front: e.target.value } : c)))} placeholder="Front (question or term)" className={field} />
              <input aria-label={`Card ${i + 1} back`} value={card.back} maxLength={1000} onChange={(e) => setCards((list) => list.map((c, j) => (j === i ? { ...c, back: e.target.value } : c)))} placeholder="Back (answer)" className={field} />
            </div>
            <input aria-label={`Card ${i + 1} key terms`} value={card.terms} onChange={(e) => setCards((list) => list.map((c, j) => (j === i ? { ...c, terms: e.target.value } : c)))} placeholder="Key terms, separated by commas (optional)" className={`${field} mt-2`} />
          </li>
        ))}
      </ol>
      <Button variant="ghost" icon={Plus} className="mt-3 w-full" onClick={() => setCards((list) => [...list, blank()])} disabled={cards.length >= 200}>
        Add a card
      </Button>
    </Sheet>
  );
}
