import { loadStarterCards, starterCardKey, starterDeckKey } from '@/content/flashcards';
import { addDays, todayISO } from '@/lib/dates';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { CHAPTERS, SUBJECT_CODES } from '@/lib/syllabus';
import type { DataMode, SubjectCode } from '@/lib/types';
import { FLASHCARD_XP } from '@/lib/xp';

/**
 * Flashcards: every syllabus topic has a starter deck that ships with the app (loaded per subject,
 * only when the library opens); your own decks live in Supabase when signed in
 * (localStorage in demo mode). Scheduling is SM-2 style. Signed in, the server schedules and pays
 * XP (review_flashcard); demo mode mirrors the same rules on the device.
 */

export type Grade = 1 | 2 | 3 | 4;
export const GRADE_LABEL: Record<Grade, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

export interface Card {
  key: string;
  front: string;
  back: string;
  keyTerms: string[];
}

export interface Deck {
  /** "starter:<id>" or the deck's uuid. */
  key: string;
  subject: SubjectCode;
  title: string;
  /** The syllabus topic of a starter deck; null for your own and squad decks. */
  topicId: string | null;
  starter: boolean;
  mine: boolean;
  visibility: 'private' | 'squad';
  squadId: string | null;
  cards: Card[];
}

export interface ReviewState {
  cardKey: string;
  ease: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  dueOn: string;
}

export interface DeckInput {
  subject: SubjectCode;
  title: string;
  visibility: 'private' | 'squad';
  squadId: string | null;
  cards: { front: string; back: string; keyTerms: string[] }[];
}

const LOCAL_DECKS = 'studyfit_decks_v1';
const LOCAL_REVIEWS = 'studyfit_card_reviews_v1';
const LOCAL_XP = 'studyfit_card_xp_v1';
const LOCAL_BESTS = 'studyfit_card_bests_v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full: not remembered
  }
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

let starterCache: Promise<Deck[]> | null = null;

/** One starter deck per syllabus topic, in syllabus order. Loaded once, then cached. */
export function starterDecks(): Promise<Deck[]> {
  starterCache ??= Promise.all(SUBJECT_CODES.map(async (subject) => ({ subject, cards: await loadStarterCards(subject) })))
    .then((loaded) =>
      loaded.flatMap(({ subject, cards }) =>
        CHAPTERS[subject].flatMap((chapter) =>
          chapter.topics
            .filter((topic) => (cards[topic.number]?.length ?? 0) > 0)
            .map((topic) => ({
              key: starterDeckKey(topic.id),
              subject,
              title: `${topic.number} ${topic.title}`,
              topicId: topic.id,
              starter: true,
              mine: false,
              visibility: 'private' as const,
              squadId: null,
              cards: cards[topic.number].map(([front, back, keyTerms], index) => ({ key: starterCardKey(topic.id, index), front, back, keyTerms: keyTerms ?? [] })),
            })),
        ),
      ),
    )
    .catch((error: unknown) => {
      starterCache = null;
      throw error;
    });
  return starterCache;
}

/** A study list of every card that is due (not new) across one subject's decks. */
export function dueDeck(decks: readonly Deck[], reviews: ReadonlyMap<string, ReviewState>, subject: SubjectCode, today = todayISO()): Deck {
  const cards = decks.filter((d) => d.subject === subject).flatMap((d) => d.cards.filter((c) => {
    const r = reviews.get(c.key);
    return r !== undefined && r.dueOn <= today;
  }));
  return { key: dueDeckKey(subject), subject, title: 'Due cards', topicId: null, starter: false, mine: false, visibility: 'private', squadId: null, cards };
}

export const dueDeckKey = (subject: SubjectCode): string => `due:${subject}`;

// ── Decks ────────────────────────────────────────────────────────────────────

interface LocalDeck {
  id: string;
  subject: SubjectCode;
  title: string;
  cards: { id: string; front: string; back: string; keyTerms: string[] }[];
}

export async function loadDecks(mode: DataMode, userId: string | null): Promise<Deck[]> {
  if (mode === 'demo') {
    const local = read<LocalDeck[]>(LOCAL_DECKS, []);
    return [
      ...local.map((d) => ({ key: d.id, subject: d.subject, title: d.title, topicId: null, starter: false, mine: true, visibility: 'private' as const, squadId: null, cards: d.cards.map((c) => ({ key: c.id, front: c.front, back: c.back, keyTerms: c.keyTerms })) })),
      ...(await starterDecks()),
    ];
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return starterDecks();
  const { data, error } = await supabase
    .from('flashcard_decks')
    .select('id, owner_id, subject, title, visibility, squad_id, flashcards(id, front, back, key_terms, position)')
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  const custom = (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    const cards = ((r.flashcards as Record<string, unknown>[] | null) ?? [])
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((c) => ({ key: String(c.id), front: String(c.front), back: String(c.back), keyTerms: (c.key_terms as string[] | null) ?? [] }));
    return {
      key: String(r.id),
      subject: r.subject as SubjectCode,
      title: String(r.title),
      topicId: null,
      starter: false,
      mine: r.owner_id === userId,
      visibility: (r.visibility as 'private' | 'squad') ?? 'private',
      squadId: (r.squad_id as string | null) ?? null,
      cards,
    } satisfies Deck;
  });
  return [...custom, ...(await starterDecks())];
}

export async function saveDeck(mode: DataMode, input: DeckInput, existingKey?: string): Promise<string> {
  const cards = input.cards.map((c) => ({ front: c.front.trim(), back: c.back.trim(), keyTerms: c.keyTerms.map((t) => t.trim()).filter(Boolean).slice(0, 12) })).filter((c) => c.front && c.back);
  const title = input.title.trim().slice(0, 80) || 'My deck';
  if (mode === 'demo') {
    const local = read<LocalDeck[]>(LOCAL_DECKS, []);
    const id = existingKey ?? newId();
    const deck: LocalDeck = { id, subject: input.subject, title, cards: cards.map((c, i) => ({ id: `${id}:${i}`, ...c })) };
    write(LOCAL_DECKS, [deck, ...local.filter((d) => d.id !== id)]);
    return id;
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Not connected');
  const deckRow = { subject: input.subject, title, visibility: input.visibility, squad_id: input.visibility === 'squad' ? input.squadId : null, updated_at: new Date().toISOString() };
  let id = existingKey;
  if (id) {
    const { error } = await supabase.from('flashcard_decks').update(deckRow).eq('id', id);
    if (error) throw new Error(error.message);
    const { error: delError } = await supabase.from('flashcards').delete().eq('deck_id', id);
    if (delError) throw new Error(delError.message);
  } else {
    const { data, error } = await supabase.from('flashcard_decks').insert(deckRow).select('id').single();
    if (error) throw new Error(error.message);
    id = String((data as { id: string }).id);
  }
  if (cards.length > 0) {
    const { error } = await supabase.from('flashcards').insert(cards.map((c, position) => ({ deck_id: id, front: c.front, back: c.back, key_terms: c.keyTerms, position })));
    if (error) throw new Error(error.message);
  }
  return id;
}

export async function deleteDeck(mode: DataMode, key: string): Promise<void> {
  if (mode === 'demo') {
    write(LOCAL_DECKS, read<LocalDeck[]>(LOCAL_DECKS, []).filter((d) => d.id !== key));
    return;
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  const { error } = await supabase.from('flashcard_decks').delete().eq('id', key);
  if (error) throw new Error(error.message);
}

// ── Reviews (SM-2) ───────────────────────────────────────────────────────────

export async function loadReviews(mode: DataMode): Promise<Map<string, ReviewState>> {
  if (mode === 'demo') return new Map(Object.entries(read<Record<string, ReviewState>>(LOCAL_REVIEWS, {})));
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return new Map();
  const { data, error } = await supabase.from('flashcard_reviews').select('card_key, ease, interval_days, reps, lapses, due_on').limit(10000);
  if (error) throw new Error(error.message);
  return new Map(
    (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      const state: ReviewState = { cardKey: String(r.card_key), ease: Number(r.ease), intervalDays: Number(r.interval_days), reps: Number(r.reps), lapses: Number(r.lapses), dueOn: String(r.due_on) };
      return [state.cardKey, state];
    }),
  );
}

/** The same rules as review_flashcard in SQL, for demo mode and instant feedback. */
export function schedule(previous: ReviewState | undefined, grade: Grade, today: string, cardKey: string): ReviewState {
  let ease = previous?.ease ?? 2.5;
  let reps = previous?.reps ?? 0;
  let lapses = previous?.lapses ?? 0;
  const last = previous?.intervalDays ?? 0;
  let interval: number;
  if (grade === 1) {
    interval = 0;
    reps = 0;
    lapses += 1;
    ease = Math.max(1.3, ease - 0.2);
  } else if (grade === 2) {
    interval = Math.max(1, Math.round(Math.max(last, 1) * 1.2));
    ease = Math.max(1.3, ease - 0.15);
    reps += 1;
  } else if (grade === 3) {
    interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(last + 1, Math.round(last * ease));
    reps += 1;
  } else {
    interval = reps === 0 ? 3 : reps === 1 ? 5 : Math.max(last + 2, Math.round(last * ease * 1.3));
    ease = Math.min(3, ease + 0.15);
    reps += 1;
  }
  interval = Math.min(interval, 365);
  return { cardKey, ease: Math.round(ease * 100) / 100, intervalDays: interval, reps, lapses, dueOn: addDays(today, interval) };
}

export interface ReviewResult {
  state: ReviewState;
  xpAwarded: number;
}

export async function reviewCard(mode: DataMode, cardKey: string, grade: Grade, previous: ReviewState | undefined): Promise<ReviewResult> {
  const today = todayISO();
  if (mode === 'demo') {
    const state = schedule(previous, grade, today, cardKey);
    const all = read<Record<string, ReviewState>>(LOCAL_REVIEWS, {});
    all[cardKey] = state;
    write(LOCAL_REVIEWS, all);
    const day = read<{ date: string; count: number; xp: number }>(LOCAL_XP, { date: today, count: 0, xp: 0 });
    const counter = day.date === today ? day : { date: today, count: 0, xp: 0 };
    counter.count += 1;
    const xp = Math.min(FLASHCARD_XP.dailyCap, Math.floor(counter.count / FLASHCARD_XP.reviewsPerXp));
    const awarded = Math.max(0, xp - counter.xp);
    counter.xp = Math.max(counter.xp, xp);
    write(LOCAL_XP, counter);
    return { state, xpAwarded: awarded };
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Not connected');
  const { data, error } = await supabase.rpc('review_flashcard', { p_card_key: cardKey, p_grade: grade });
  if (error) throw new Error(error.message);
  const r = data as { interval_days: number; due_on: string; ease: number; xp_awarded: number };
  const local = schedule(previous, grade, today, cardKey);
  return { state: { ...local, intervalDays: r.interval_days, dueOn: r.due_on, ease: Number(r.ease) }, xpAwarded: r.xp_awarded };
}

export interface DeckProgress {
  due: number;
  fresh: number;
  learned: number;
}

export function deckProgress(deck: Deck, reviews: ReadonlyMap<string, ReviewState>, today = todayISO()): DeckProgress {
  let due = 0;
  let fresh = 0;
  let learned = 0;
  for (const card of deck.cards) {
    const state = reviews.get(card.key);
    if (!state) fresh += 1;
    else if (state.dueOn <= today) due += 1;
    else learned += 1;
  }
  return { due, fresh, learned };
}

/** A review session: due cards first (most overdue first), then up to `newLimit` new ones. */
export function studyQueue(deck: Deck, reviews: ReadonlyMap<string, ReviewState>, newLimit = 10, today = todayISO()): Card[] {
  const due = deck.cards.filter((c) => reviews.get(c.key) && reviews.get(c.key)!.dueOn <= today).sort((a, b) => reviews.get(a.key)!.dueOn.localeCompare(reviews.get(b.key)!.dueOn));
  const fresh = deck.cards.filter((c) => !reviews.get(c.key)).slice(0, newLimit);
  return [...due, ...fresh];
}

/** Total cards due across the given decks (Up Next and the Training badge). */
export function totalDue(decks: readonly Deck[], reviews: ReadonlyMap<string, ReviewState>, today = todayISO()): number {
  return decks.reduce((sum, deck) => sum + deckProgress(deck, reviews, today).due, 0);
}

// ── Match mode personal bests ────────────────────────────────────────────────

export async function getBest(mode: DataMode, deckKey: string): Promise<number | null> {
  if (mode === 'demo') return read<Record<string, number>>(LOCAL_BESTS, {})[deckKey] ?? null;
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;
  const { data } = await supabase.from('flashcard_bests').select('best_ms').eq('deck_key', deckKey).maybeSingle();
  return data ? Number((data as { best_ms: number }).best_ms) : null;
}

export async function saveBest(mode: DataMode, userId: string | null, deckKey: string, ms: number): Promise<boolean> {
  const previous = await getBest(mode, deckKey);
  if (previous !== null && previous <= ms) return false;
  if (mode === 'demo' || !userId) {
    const all = read<Record<string, number>>(LOCAL_BESTS, {});
    all[deckKey] = ms;
    write(LOCAL_BESTS, all);
    return true;
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return false;
  const { error } = await supabase.from('flashcard_bests').upsert({ user_id: userId, deck_key: deckKey, best_ms: Math.max(1000, Math.round(ms)), set_at: new Date().toISOString() });
  return !error;
}

/** Highlights the deck's key terms inside an answer (Write mode): returns text segments. */
export function highlightTerms(text: string, terms: readonly string[]): { text: string; hit: boolean }[] {
  const clean = terms.map((t) => t.trim()).filter((t) => t.length > 1);
  if (clean.length === 0) return [{ text, hit: false }];
  const pattern = new RegExp(`(${clean.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(pattern).filter(Boolean).map((part) => ({ text: part, hit: clean.some((t) => t.toLowerCase() === part.toLowerCase()) }));
}

/** Which key terms a typed answer used (case-insensitive). */
export function termsUsed(answer: string, terms: readonly string[]): { term: string; used: boolean }[] {
  const lower = answer.toLowerCase();
  return terms.map((term) => ({ term, used: term.trim().length > 0 && lower.includes(term.trim().toLowerCase()) }));
}
