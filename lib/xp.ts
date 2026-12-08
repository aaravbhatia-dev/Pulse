/**
 * The XP economy: every source of XP, its rate and its daily cap, in one table.
 * Postgres is the referee (the server keeps score); each entry names the SQL that enforces it.
 * Rule: focused study time stays the biggest single source, and no non-focus source may
 * exceed ~35% of a typical day's XP (90 focus minutes + 2 debriefs + 1 Focus Lock ≈ 165 XP).
 * Add new sources here, never ad hoc.
 */
import { XP_FOCUS_LOCK_BONUS, XP_PER_DEBRIEF, XP_PER_MINUTE } from './constants';

export const QUESTION_XP = {
  /** Per mark the server marks itself (MCQ, calculations). */
  perAutoMark: 1,
  /** Per mark the student ticks against the mark scheme (can't be verified). */
  perSelfMark: 0.5,
  dailyCap: 40,
} as const;

export const FLASHCARD_XP = { reviewsPerXp: 5, dailyCap: 20 } as const;
export const QUIZ_XP = { pointsPerXp: 50, dailyCap: 60, minPlayers: 2 } as const;

/** Focus minutes logged per day (log_study_session). */
export const FOCUS_MINUTES_DAILY_CAP = 720;

export interface XpSource {
  id: string;
  label: string;
  rate: string;
  dailyCap: string;
  enforcedBy: string;
}

export const XP_SOURCES: XpSource[] = [
  { id: 'focus', label: 'Focus minutes', rate: `${XP_PER_MINUTE} XP per minute`, dailyCap: `${FOCUS_MINUTES_DAILY_CAP} minutes`, enforcedBy: 'log_study_session' },
  { id: 'debrief', label: 'Session debrief', rate: `${XP_PER_DEBRIEF} XP per debriefed session`, dailyCap: 'one per session', enforcedBy: 'log_study_session' },
  { id: 'focus_lock', label: 'Unbroken Focus Lock', rate: `${XP_FOCUS_LOCK_BONUS} XP`, dailyCap: 'one per session (10+ min)', enforcedBy: 'log_study_session' },
  {
    id: 'questions',
    label: 'Question practice',
    rate: `${QUESTION_XP.perAutoMark} XP per auto-marked mark, ${QUESTION_XP.perSelfMark} per self-marked mark`,
    dailyCap: `${QUESTION_XP.dailyCap} XP`,
    enforcedBy: 'submit_question_attempt',
  },
  { id: 'flashcards', label: 'Flashcard reviews', rate: `1 XP per ${FLASHCARD_XP.reviewsPerXp} reviews`, dailyCap: `${FLASHCARD_XP.dailyCap} XP`, enforcedBy: 'review_flashcard' },
  {
    id: 'quiz',
    label: 'Live squad quiz',
    rate: `1 XP per ${QUIZ_XP.pointsPerXp} points (rooms with ${QUIZ_XP.minPlayers}+ players)`,
    dailyCap: `${QUIZ_XP.dailyCap} XP`,
    enforcedBy: 'advance_quiz_room',
  },
];

/** XP for one question attempt, given XP already earned from questions today. */
export function questionAttemptXp(autoMarks: number, selfMarks: number, earnedToday: number): number {
  const raw = Math.floor(autoMarks * QUESTION_XP.perAutoMark + selfMarks * QUESTION_XP.perSelfMark);
  return Math.max(0, Math.min(raw, QUESTION_XP.dailyCap - earnedToday));
}
