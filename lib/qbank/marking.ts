import { questionAttemptXp } from '../xp';
import { numericCorrect } from './numeric';
import { templateValues } from './template';
import type { AttemptResult, NumericPart, PartResponse, PartResult, QuestionDoc, QuestionPart } from './types';

/** Mirrors the per-part rules in submit_question_attempt (the server's verdict wins). */

export function expectedValue(part: NumericPart, values: Record<string, number>): number | null {
  if (typeof part.answer === 'number') return part.answer;
  const value = values[part.answer];
  return Number.isFinite(value) ? value : null;
}

function claimed(response: PartResponse | undefined): number {
  const marks = response?.selfMarks;
  return typeof marks === 'number' && Number.isInteger(marks) && marks >= 0 && marks <= 99 ? marks : 0;
}

export function markPart(part: QuestionPart, response: PartResponse | undefined, values: Record<string, number>): PartResult {
  const max = Math.max(0, part.marks);
  if (part.kind === 'mcq') {
    const correct = response?.choice === part.key;
    return { awarded: correct ? max : 0, max, correct, expected: null };
  }
  if (part.kind === 'numeric') {
    const expected = expectedValue(part, values);
    const correct = numericCorrect(response?.value?.slice(0, 40), expected, part.tolerance);
    // A wrong final answer can still earn the method marks the student ticks.
    return { awarded: correct ? max : Math.min(claimed(response), Math.max(max - 1, 0)), max, correct, expected };
  }
  return { awarded: Math.min(claimed(response), max), max, correct: null, expected: null };
}

export interface Marked {
  parts: PartResult[];
  marksAwarded: number;
  maxMarks: number;
  autoMarks: number;
  selfMarks: number;
}

export function markQuestion(question: QuestionDoc, seed: number, responses: (PartResponse | undefined)[]): Marked {
  const values = templateValues(question.template, seed);
  let autoMarks = 0;
  let selfMarks = 0;
  let maxMarks = 0;
  const parts = question.parts.map((part, index) => {
    const result = markPart(part, responses[index], values);
    maxMarks += result.max;
    if (result.correct === true) autoMarks += result.awarded;
    else selfMarks += result.awarded;
    return result;
  });
  return { parts, marksAwarded: autoMarks + selfMarks, maxMarks, autoMarks, selfMarks };
}

/** Local marking for demo mode (and instant feedback before the server replies). */
export function markAttempt(
  question: QuestionDoc,
  seed: number,
  responses: (PartResponse | undefined)[],
  meta: { id: string; date: string; xpEarnedToday: number },
): AttemptResult {
  const marked = markQuestion(question, seed, responses);
  return {
    id: meta.id,
    ...marked,
    xp: questionAttemptXp(marked.autoMarks, marked.selfMarks, meta.xpEarnedToday),
    date: meta.date,
  };
}

/** True when every part is marked by the app (MCQ and numeric): fit for quick quizzes. */
export function isAutoMarked(question: QuestionDoc): boolean {
  return question.parts.every((part) => part.kind !== 'self');
}

export function totalMarks(question: QuestionDoc): number {
  return question.parts.reduce((sum, part) => sum + part.marks, 0);
}
