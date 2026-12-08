import type { Deck } from '@/lib/flashcards';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

/**
 * Live squad quiz. The server referees: answers live in a private table, players submit through
 * submit_quiz_answer (server time, speed points), and the right answer is revealed only when a
 * question is over. Realtime streams the room and the scores; RLS keeps it inside the squad.
 */

export const QUESTION_SECONDS = 15;

export interface QuizQuestion {
  prompt: string;
  options: string[];
}

export interface QuizQuestionWithAnswer extends QuizQuestion {
  answer: number;
}

export interface QuizRoom {
  id: string;
  squadId: string;
  hostId: string;
  code: string;
  title: string;
  status: 'lobby' | 'live' | 'done';
  questions: QuizQuestion[];
  currentIndex: number;
  questionStartedAt: string | null;
}

export interface QuizPlayer {
  userId: string;
  name: string;
  color: string;
  score: number;
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const trim = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Ten multiple-choice questions from a deck: the front asks, four backs answer. */
export function quizFromDeck(deck: Deck, count = 10): QuizQuestionWithAnswer[] {
  const cards = deck.cards.filter((c) => c.front.trim() && c.back.trim());
  if (cards.length < 4) return [];
  return shuffle(cards)
    .slice(0, count)
    .map((card) => {
      const distractors = shuffle(cards.filter((c) => c.key !== card.key && c.back.trim().toLowerCase() !== card.back.trim().toLowerCase()))
        .slice(0, 3)
        .map((c) => trim(c.back, 110));
      const options = shuffle([trim(card.back, 110), ...distractors]);
      return { prompt: trim(card.front, 300), options, answer: options.indexOf(trim(card.back, 110)) };
    });
}

/** Speed points: up to 1,000 for an instant right answer, at least 500 for a right answer in time. */
export function speedPoints(correct: boolean, elapsedSeconds: number): number {
  if (!correct) return 0;
  return Math.round(1000 * (1 - Math.min(elapsedSeconds, QUESTION_SECONDS) / 30));
}

function client() {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Not connected');
  return supabase;
}

function roomFromRow(r: Record<string, unknown>): QuizRoom {
  return {
    id: String(r.id),
    squadId: String(r.squad_id),
    hostId: String(r.host_id),
    code: String(r.code),
    title: String(r.title),
    status: r.status as QuizRoom['status'],
    questions: (r.questions as QuizQuestion[]) ?? [],
    currentIndex: Number(r.current_index),
    questionStartedAt: (r.question_started_at as string | null) ?? null,
  };
}

export async function createRoom(squadId: string, title: string, subject: string | null, questions: QuizQuestionWithAnswer[]): Promise<{ roomId: string; code: string }> {
  const { data, error } = await client().rpc('create_quiz_room', { p_squad_id: squadId, p_title: title, p_subject: subject, p_questions: questions });
  if (error) throw new Error(error.message);
  const r = data as { room_id: string; code: string };
  return { roomId: r.room_id, code: r.code };
}

export async function joinRoom(code: string): Promise<string> {
  const { data, error } = await client().rpc('join_quiz_room', { p_code: code });
  if (error) throw new Error(error.message.includes('not_found') ? 'No open quiz with that code.' : error.message.includes('forbidden') ? 'That quiz is for another squad.' : error.message);
  return String(data);
}

export async function advanceRoom(roomId: string): Promise<void> {
  const { error } = await client().rpc('advance_quiz_room', { p_room: roomId });
  if (error) throw new Error(error.message);
}

export async function submitAnswer(roomId: string, index: number, choice: number): Promise<{ correct: boolean; points: number }> {
  const { data, error } = await client().rpc('submit_quiz_answer', { p_room: roomId, p_index: index, p_choice: choice });
  if (error) throw new Error(error.message);
  return data as { correct: boolean; points: number };
}

export async function revealAnswer(roomId: string, index: number): Promise<number | null> {
  const { data, error } = await client().rpc('quiz_reveal', { p_room: roomId, p_index: index });
  if (error) return null;
  return typeof data === 'number' ? data : null;
}

export async function fetchRoom(roomId: string): Promise<{ room: QuizRoom; players: QuizPlayer[] } | null> {
  const supabase = client();
  const [{ data: room }, { data: players }] = await Promise.all([
    supabase.from('quiz_rooms').select('*').eq('id', roomId).maybeSingle(),
    supabase.from('quiz_players').select('user_id, score, profiles(display_name, avatar_color)').eq('room_id', roomId),
  ]);
  if (!room) return null;
  return {
    room: roomFromRow(room as Record<string, unknown>),
    players: (players ?? [])
      .map((row) => {
        const r = row as Record<string, unknown>;
        const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as { display_name?: string; avatar_color?: string } | null;
        return { userId: String(r.user_id), score: Number(r.score) || 0, name: p?.display_name ?? 'Player', color: p?.avatar_color ?? '#3B82F6' };
      })
      .sort((a, b) => b.score - a.score),
  };
}

/** Open rooms in my squads (the "join" banner in Squads). */
export async function openRooms(squadId: string): Promise<QuizRoom[]> {
  const { data } = await client().from('quiz_rooms').select('*').eq('squad_id', squadId).neq('status', 'done').order('created_at', { ascending: false }).limit(3);
  return (data ?? []).map((r) => roomFromRow(r as Record<string, unknown>));
}

/** Streams room and score changes; returns a cleanup function. */
export function watchRoom(roomId: string, onChange: () => void): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => undefined;
  const channel = supabase
    .channel(`quiz:${roomId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_rooms', filter: `id=eq.${roomId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_players', filter: `room_id=eq.${roomId}` }, onChange)
    .subscribe();
  return () => void supabase.removeChannel(channel);
}
