import type { MarkLossTag, Rag } from '../types';
import { isAutoMarked, totalMarks } from './marking';
import type { StoredSet } from './session';
import { allocate, forTier, minutesFor, pickMixed, shuffle, styleOf, type PaperSpec } from './sets';
import type { PaperStyle, QuestionDoc, Tier } from './types';

/**
 * Training's three drills, built from the question bank:
 *   Warm-Up   → the Redo list first, then a short auto-marked quiz (15–25 min)
 *   Drill     → one topic, questions in the styles of the subject's papers (~45 min)
 *   Match Sim → a past-paper-style paper with the real structure and timing
 */

type Random = () => number;

export const WARM_UP_MINUTES = { min: 15, max: 25 } as const;
export const DRILL_MINUTES = 45;
/** Whole-syllabus Match Sims open once the bank covers this share of the subject's topic weight. */
export const SYLLABUS_COVERAGE_NEEDED = 0.6;

const STYLE_ORDER: Record<PaperStyle, number> = { mcq: 0, theory: 1, practical: 2 };
const roundUp5 = (minutes: number) => Math.ceil(minutes / 5) * 5;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const bySyllabus = (a: QuestionDoc, b: QuestionDoc) => a.topicId.localeCompare(b.topicId, undefined, { numeric: true }) || a.id.localeCompare(b.id);

export interface DrillPlan {
  questions: QuestionDoc[];
  /** Planned session length. */
  minutes: number;
}

export function buildWarmUp(
  bank: readonly QuestionDoc[],
  options: { tier?: Tier; redoIds?: readonly string[]; recent?: ReadonlySet<string>; random?: Random } = {},
): DrillPlan {
  const pool = forTier(bank, options.tier);
  const byId = new Map(pool.map((q) => [q.id, q]));
  const chosen: QuestionDoc[] = [];
  for (const id of options.redoIds ?? []) {
    const question = byId.get(id);
    if (question && chosen.length < 5) chosen.push(question);
  }
  const taken = new Set(chosen.map((q) => q.id));
  const quiz = pickMixed(pool.filter((q) => isAutoMarked(q) && !taken.has(q.id)), pool.length, options.recent, options.random);
  for (const question of quiz) {
    if (chosen.length >= 12 || minutesFor([...chosen, question]) > WARM_UP_MINUTES.max) break;
    chosen.push(question);
  }
  return { questions: chosen, minutes: clamp(roundUp5(minutesFor(chosen)), WARM_UP_MINUTES.min, WARM_UP_MINUTES.max) };
}

export function buildTopicDrill(
  bank: readonly QuestionDoc[],
  options: { topicId: string; tier?: Tier; recent?: ReadonlySet<string>; targetMinutes?: number; random?: Random },
): DrillPlan {
  const target = options.targetMinutes ?? DRILL_MINUTES;
  const pool = forTier(bank, options.tier).filter((q) => q.topicId === options.topicId);
  const chosen: QuestionDoc[] = [];
  for (const question of pickMixed(pool, pool.length, options.recent, options.random)) {
    if (chosen.length > 0 && minutesFor([...chosen, question]) > target) continue;
    chosen.push(question);
  }
  // Exam order: multiple choice, then theory, then practical; gentle to hard within each.
  chosen.sort((a, b) => STYLE_ORDER[styleOf(a)] - STYLE_ORDER[styleOf(b)] || a.difficulty - b.difficulty);
  return { questions: chosen, minutes: clamp(roundUp5(minutesFor(chosen)), 15, target) };
}

/** How many questions there are for a topic (at a tier), by paper style. */
export function topicCounts(bank: readonly QuestionDoc[], tier?: Tier): Map<string, Record<PaperStyle, number>> {
  const counts = new Map<string, Record<PaperStyle, number>>();
  for (const question of forTier(bank, tier)) {
    const entry = counts.get(question.topicId) ?? { mcq: 0, theory: 0, practical: 0 };
    entry[styleOf(question)] += 1;
    counts.set(question.topicId, entry);
  }
  return counts;
}

// ── Match Sim ──────────────────────────────────────────────────────────────────

export type MatchScope = { kind: 'syllabus' } | { kind: 'topics'; topicIds: readonly string[] };

export interface MatchSimPlan {
  paper: PaperSpec;
  questions: QuestionDoc[] | null;
  /** Marks on the built paper. */
  marks: number;
  /** Questions (MCQ papers) or marks (written papers) the real paper has. */
  target: number;
  minutes: number;
  /** Share of the whole syllabus (by topic weight) with questions for this paper (0–1). */
  coverage: number;
  /** Shorter than the real paper (not enough questions in scope); time is scaled to match. */
  short: boolean;
  reason?: 'empty' | 'coverage';
}

export const paperTarget = (paper: PaperSpec): number => (paper.format === 'mcq' ? paper.questions ?? 40 : paper.marks ?? 80);
const unitsOf = (paper: PaperSpec, question: QuestionDoc): number => (paper.format === 'mcq' ? 1 : totalMarks(question));

export function poolForPaper(bank: readonly QuestionDoc[], paper: PaperSpec): QuestionDoc[] {
  return forTier(bank, paper.tier === 'all' ? undefined : paper.tier).filter((q) => styleOf(q) === paper.format);
}

export function coverageFor(pool: readonly QuestionDoc[], weights: Record<string, number>): number {
  const total = Object.values(weights).reduce((s, w) => s + w, 0);
  if (total <= 0) return 0;
  const present = new Set(pool.map((q) => q.topicId));
  return Object.entries(weights).reduce((s, [id, w]) => s + (present.has(id) ? w : 0), 0) / total;
}

export function buildMatchSim(
  bank: readonly QuestionDoc[],
  paper: PaperSpec,
  weights: Record<string, number>,
  scope: MatchScope,
  random: Random = Math.random,
): MatchSimPlan {
  const target = paperTarget(paper);
  const allForPaper = poolForPaper(bank, paper);
  const coverage = coverageFor(allForPaper, weights);
  const scoped = scope.kind === 'topics' ? allForPaper.filter((q) => scope.topicIds.includes(q.topicId)) : allForPaper;
  const empty = { paper, questions: null, marks: 0, target, minutes: paper.minutes, coverage, short: false };
  if (scoped.length === 0) return { ...empty, reason: 'empty' };
  if (scope.kind === 'syllabus' && coverage < SYLLABUS_COVERAGE_NEEDED) return { ...empty, reason: 'coverage' };

  const available = scoped.reduce((s, q) => s + unitsOf(paper, q), 0);
  const goal = Math.min(target, available);
  const topics = [...new Set(scoped.map((q) => q.topicId))];
  const slots = allocate(Object.fromEntries(topics.map((id) => [id, weights[id] ?? 1])), goal);

  // One attempt: fill each topic's share by weight, then top up towards the paper's total.
  const attempt = (): { chosen: QuestionDoc[]; units: number } => {
    const byTopic = new Map<string, QuestionDoc[]>();
    for (const question of shuffle(scoped, random)) byTopic.set(question.topicId, [...(byTopic.get(question.topicId) ?? []), question]);
    const chosen: QuestionDoc[] = [];
    const taken = new Set<string>();
    let units = 0;
    for (const [topic, slot] of Object.entries(slots)) {
      let got = 0;
      for (const question of byTopic.get(topic) ?? []) {
        const size = unitsOf(paper, question);
        if (got >= slot || (paper.format !== 'mcq' && got > 0 && got + size > slot + 3)) continue;
        chosen.push(question);
        taken.add(question.id);
        got += size;
        units += size;
      }
    }
    for (const question of shuffle(scoped, random)) {
      if (units >= goal) break;
      const size = unitsOf(paper, question);
      if (taken.has(question.id) || (paper.format !== 'mcq' && units + size > goal + 3)) continue;
      chosen.push(question);
      taken.add(question.id);
      units += size;
    }
    return { chosen, units };
  };

  // Written papers are built from whole questions: try several mixes and keep the closest to the real total.
  let best = attempt();
  for (let i = 0; i < (paper.format === 'mcq' ? 0 : 40) && best.units !== goal; i += 1) {
    const next = attempt();
    if (Math.abs(next.units - goal) < Math.abs(best.units - goal)) best = next;
  }
  const { chosen, units } = best;
  chosen.sort(bySyllabus);
  // Written papers are built from whole questions, so a paper within 3 marks of the real total counts as full length.
  const short = units < target - (paper.format === 'mcq' ? 0 : 3);
  return {
    paper,
    questions: chosen,
    marks: chosen.reduce((s, q) => s + totalMarks(q), 0),
    target,
    minutes: short ? Math.max(10, Math.round((paper.minutes * units) / target)) : paper.minutes,
    coverage,
    short,
  };
}

// ── After a set ───────────────────────────────────────────────────────────────

/** Mark-loss tags suggested from the answers (the student can change them in the debrief). */
export function inferMarkLossTags(stored: StoredSet | null, timedOut: boolean): MarkLossTag[] {
  if (!stored) return [];
  const tags = new Set<MarkLossTag>();
  for (const result of Object.values(stored.progress.results)) {
    for (const part of result.parts) {
      if (part.expected !== null && part.correct === false) tags.add(part.awarded > 0 ? 'calculation_slip' : 'forgot_formula');
      else if (part.correct === null && part.max >= 2 && part.awarded < part.max / 2) tags.add('misread_command_word');
    }
  }
  const unanswered = stored.set.items.length - Object.keys(stored.progress.results).length;
  if (timedOut && unanswered > 0) tags.add('time_pressure');
  return [...tags];
}

/** The topic a set item belongs to (ids are validated as `<topicId>-NNN`). */
export function itemTopic(item: { questionId: string; topicId?: string }): string {
  return item.topicId ?? item.questionId.slice(0, item.questionId.lastIndexOf('-'));
}

/** Confidence suggested from a score: 80%+ green, 50%+ amber, below that red. */
export function ragForRatio(ratio: number): Rag {
  return ratio >= 0.8 ? 'green' : ratio >= 0.5 ? 'amber' : 'red';
}

export interface SetResult {
  awarded: number;
  /** Marks available on the questions answered. */
  answeredMax: number;
  /** Marks on the whole set (null for sets saved before Phase 2B, which didn't record them). */
  setMax: number | null;
  answered: number;
  questions: number;
  xp: number;
  /** Share of the answered marks gained (null when nothing was answered). */
  accuracy: number | null;
  /** Share of the whole set's marks gained: skipped questions count as zero (Match Sims). */
  paperRatio: number | null;
}

export function setResult(stored: StoredSet | null): SetResult | null {
  if (!stored) return null;
  let awarded = 0;
  let answeredMax = 0;
  let xp = 0;
  const results = Object.values(stored.progress.results);
  for (const result of results) {
    awarded += result.marksAwarded;
    answeredMax += result.maxMarks;
    xp += result.xp;
  }
  const items = stored.set.items;
  const setMax = items.length > 0 && items.every((item) => typeof item.marks === 'number') ? items.reduce((s, item) => s + (item.marks ?? 0), 0) : null;
  return {
    awarded,
    answeredMax,
    setMax,
    answered: results.length,
    questions: items.length,
    xp,
    accuracy: answeredMax > 0 ? awarded / answeredMax : null,
    paperRatio: setMax && setMax > 0 ? awarded / setMax : answeredMax > 0 ? awarded / answeredMax : null,
  };
}

/** Marks by topic for the questions answered. */
export function topicTotals(stored: StoredSet | null): Map<string, { awarded: number; max: number }> {
  const totals = new Map<string, { awarded: number; max: number }>();
  if (!stored) return totals;
  for (const item of stored.set.items) {
    const result = stored.progress.results[item.questionId];
    if (!result) continue;
    const topic = itemTopic(item);
    const entry = totals.get(topic) ?? { awarded: 0, max: 0 };
    entry.awarded += result.marksAwarded;
    entry.max += result.maxMarks;
    totals.set(topic, entry);
  }
  return totals;
}

/** Topics where the student scored under half, weakest first. */
export function weakTopics(stored: StoredSet | null): { topicId: string; awarded: number; max: number }[] {
  return [...topicTotals(stored)]
    .filter(([, t]) => t.max > 0 && t.awarded / t.max < 0.5)
    .map(([topicId, t]) => ({ topicId, ...t }))
    .sort((a, b) => a.awarded / a.max - b.awarded / b.max || b.max - a.max);
}

/**
 * Mastery updates from a mixed set (Warm-Up, Match Sim): a topic is rated only when enough of it
 * was answered to say something (at least `minMarks` marks), so one lucky answer can't turn it green.
 */
export function topicReviews(stored: StoredSet | null, minMarks = 3): { topicId: string; rag: Rag }[] {
  return [...topicTotals(stored)].filter(([, t]) => t.max >= minMarks).map(([topicId, t]) => ({ topicId, rag: ragForRatio(t.awarded / t.max) }));
}
