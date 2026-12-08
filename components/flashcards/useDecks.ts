'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadDecks, loadReviews, type Deck, type ReviewState } from '@/lib/flashcards';
import { useStudyFit } from '@/lib/state/studyfit-store';

/** Decks (starter + your own + shared with your squads) and your review state. */
export function useDecks(enabled = true) {
  const { mode, userId } = useStudyFit();
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [reviews, setReviews] = useState<Map<string, ReviewState>>(new Map());
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setError(false);
    Promise.all([loadDecks(mode, userId), loadReviews(mode).catch(() => new Map<string, ReviewState>())])
      .then(([d, r]) => {
        if (cancelled) return;
        setDecks(d);
        setReviews(r);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [enabled, mode, userId, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { decks, reviews, error, reload, setReviews };
}
