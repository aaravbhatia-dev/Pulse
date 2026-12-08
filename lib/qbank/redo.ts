import type { QuestionAttempt } from './types';

/**
 * The Redo list: every question that lost marks comes back with spaced repetition.
 * A miss brings it back tomorrow; then it must be fully right three times, spaced
 * 1 → 3 → 7 days apart, before it leaves the list. Another miss starts it over.
 */

const DAY = 86_400_000;
const AFTER_MISS_DAYS = 1;
const AFTER_CORRECT_DAYS = [3, 7];
const CLEAR_AFTER = 3;

export interface RedoEntry {
  questionId: string;
  subject: QuestionAttempt['subject'];
  topicId: string | null;
  misses: number;
  /** Full-marks redos since the last miss. */
  streak: number;
  lastAt: string;
  dueAt: string;
  lastScore: number;
}

export function redoEntries(attempts: readonly QuestionAttempt[]): RedoEntry[] {
  const byQuestion = new Map<string, QuestionAttempt[]>();
  for (const attempt of attempts) {
    const list = byQuestion.get(attempt.questionId) ?? [];
    list.push(attempt);
    byQuestion.set(attempt.questionId, list);
  }
  const entries: RedoEntry[] = [];
  for (const [questionId, list] of byQuestion) {
    list.sort((a, b) => a.at.localeCompare(b.at));
    let inList = false;
    let misses = 0;
    let streak = 0;
    let due = 0;
    for (const attempt of list) {
      const at = Date.parse(attempt.at);
      if (attempt.marksAwarded < attempt.maxMarks) {
        inList = true;
        misses += 1;
        streak = 0;
        due = at + AFTER_MISS_DAYS * DAY;
      } else if (inList) {
        streak += 1;
        if (streak >= CLEAR_AFTER) {
          inList = false;
          misses = 0;
          streak = 0;
        } else {
          due = at + AFTER_CORRECT_DAYS[streak - 1] * DAY;
        }
      }
    }
    if (!inList) continue;
    const last = list[list.length - 1];
    entries.push({
      questionId,
      subject: last.subject,
      topicId: last.topicId,
      misses,
      streak,
      lastAt: last.at,
      dueAt: new Date(due).toISOString(),
      lastScore: last.maxMarks > 0 ? last.marksAwarded / last.maxMarks : 0,
    });
  }
  return entries.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export function splitRedo(entries: readonly RedoEntry[], now: Date = new Date()): { due: RedoEntry[]; later: RedoEntry[] } {
  const cutoff = now.toISOString();
  return { due: entries.filter((e) => e.dueAt <= cutoff), later: entries.filter((e) => e.dueAt > cutoff) };
}
