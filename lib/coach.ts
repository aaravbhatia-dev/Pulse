import type { QuestionAttempt } from '@/lib/qbank/types';
import type { StudySession, SubjectCode, TopicMastery } from '@/lib/types';

/**
 * Weak-spot coach: ranks topics by how much they need you, from three kinds of evidence:
 * your own RAG rating, marks lost in debriefs (mark-loss tags) and question-bank results.
 */
export interface WeakSpot {
  topicId: string;
  subject: SubjectCode;
  score: number;
  reasons: string[];
}

const RAG_SCORE: Record<string, number> = { red: 3, amber: 1.5, green: 0 };

export function rankWeakSpots(input: {
  subjects: readonly SubjectCode[];
  mastery: Record<string, TopicMastery>;
  sessions: readonly StudySession[];
  attempts: readonly QuestionAttempt[];
  today: string;
  limit?: number;
}): WeakSpot[] {
  const since = new Date(new Date(`${input.today}T12:00:00`).getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const spots = new Map<string, WeakSpot>();
  const get = (topicId: string, subject: SubjectCode) => {
    let spot = spots.get(topicId);
    if (!spot) spots.set(topicId, (spot = { topicId, subject, score: 0, reasons: [] }));
    return spot;
  };

  for (const m of Object.values(input.mastery)) {
    if (!input.subjects.includes(m.subject)) continue;
    const spot = get(m.topicId, m.subject);
    spot.score += RAG_SCORE[m.rag] ?? 0;
    if (m.rag === 'red') spot.reasons.push('Rated red');
    else if (m.rag === 'amber') spot.reasons.push('Rated amber');
    if (m.errorCount > 0) spot.score += Math.min(m.errorCount, 10) * 0.25;
  }

  const tagsByTopic = new Map<string, number>();
  for (const s of input.sessions) {
    if (!s.topicId || s.date < since || !input.subjects.includes(s.subject)) continue;
    if (s.markLossTags.length > 0) {
      tagsByTopic.set(s.topicId, (tagsByTopic.get(s.topicId) ?? 0) + s.markLossTags.length);
      get(s.topicId, s.subject);
    }
  }
  for (const [topicId, count] of tagsByTopic) {
    const spot = spots.get(topicId)!;
    spot.score += count * 0.4;
    spot.reasons.push(`${count} lost-mark ${count === 1 ? 'tag' : 'tags'} this month`);
  }

  const marks = new Map<string, { got: number; max: number; subject: SubjectCode }>();
  for (const a of input.attempts) {
    if (!a.topicId || !a.subject || a.date < since || !input.subjects.includes(a.subject)) continue;
    const m = marks.get(a.topicId) ?? { got: 0, max: 0, subject: a.subject };
    m.got += a.marksAwarded;
    m.max += a.maxMarks;
    marks.set(a.topicId, m);
  }
  for (const [topicId, m] of marks) {
    if (m.max < 4) continue;
    const accuracy = m.got / m.max;
    const spot = get(topicId, m.subject);
    spot.score += (1 - accuracy) * 3;
    if (accuracy < 0.7) spot.reasons.push(`${Math.round(accuracy * 100)}% on questions`);
    else spot.score -= 0.5;
  }

  return [...spots.values()]
    .filter((s) => s.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, input.limit ?? 3);
}
