import type { QuestionSet } from './sets';
import type { AttemptResult, PartResponse } from './types';

/**
 * A question set in progress, kept on the device so a refresh or a closed tab resumes
 * where the student stopped. Only the last few sets are kept.
 */

const PREFIX = 'studyfit_qset_v1:';
const INDEX_KEY = 'studyfit_qsets_v1';
const KEEP = 6;

export interface SetProgress {
  index: number;
  responses: Record<string, PartResponse[]>;
  results: Record<string, AttemptResult>;
  /** Questions whose mark scheme has been shown (self-marking in progress). */
  revealed: Record<string, boolean>;
  /** Attempt id per question, fixed before submitting so retries are idempotent. */
  attemptIds: Record<string, string>;
  startedAt: string;
  finishedAt: string | null;
}

export interface StoredSet {
  set: QuestionSet;
  progress: SetProgress;
}

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the set still works for this page view.
  }
}

export function freshProgress(): SetProgress {
  return { index: 0, responses: {}, results: {}, revealed: {}, attemptIds: {}, startedAt: new Date().toISOString(), finishedAt: null };
}

export function saveSet(stored: StoredSet): void {
  write(PREFIX + stored.set.id, stored);
  const ids = (read<string[]>(INDEX_KEY) ?? []).filter((id) => id !== stored.set.id);
  ids.unshift(stored.set.id);
  for (const old of ids.slice(KEEP)) {
    try {
      window.localStorage.removeItem(PREFIX + old);
    } catch {
      // ignore
    }
  }
  write(INDEX_KEY, ids.slice(0, KEEP));
}

export function loadSet(id: string | null | undefined): StoredSet | null {
  if (!id || typeof window === 'undefined') return null;
  return read<StoredSet>(PREFIX + id);
}

export function updateProgress(id: string, update: (progress: SetProgress) => SetProgress): StoredSet | null {
  const stored = loadSet(id);
  if (!stored) return null;
  const next = { ...stored, progress: update(stored.progress) };
  write(PREFIX + id, next);
  return next;
}

/** Marks and XP so far in a set. */
export function setScore(stored: StoredSet | null): { awarded: number; max: number; xp: number; answered: number } {
  const results = Object.values(stored?.progress.results ?? {});
  return {
    awarded: results.reduce((s, r) => s + r.marksAwarded, 0),
    max: results.reduce((s, r) => s + r.maxMarks, 0),
    xp: results.reduce((s, r) => s + r.xp, 0),
    answered: results.length,
  };
}
