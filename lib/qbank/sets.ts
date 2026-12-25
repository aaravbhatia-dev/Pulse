import type { SubjectCode } from '../types';
import { isAutoMarked, totalMarks } from './marking';
import { normaliseSeed, randomSeed } from './template';
import type { PaperStyle, QuestionDoc, Tier } from './types';

/** Builds practice sets from the bank: topic practice, quick quiz, mock papers, worksheets, redo. */

/** warmup: Training's Warm-Up (Redo + quick quiz); topic: a Drill; mock: a Match Sim. */
export type SetMode = 'warmup' | 'topic' | 'quick' | 'mock' | 'worksheet' | 'redo';

export interface SetItem {
  questionId: string;
  seed: number;
  /** Kept with the set so results can be read without the bank (sets saved before Phase 2B lack these). */
  topicId?: string;
  marks?: number;
}

export interface QuestionSet {
  id: string;
  mode: SetMode;
  subject: SubjectCode;
  topicIds: string[];
  title: string;
  items: SetItem[];
  minutes: number;
  createdAt: string;
  tier?: Tier;
  paperCode?: string;
}

/**
 * Which questions a paper (or one of its sections) may use. Every field is optional: by
 * default a paper takes every question in its own style from the whole syllabus.
 */
export interface PaperFilter {
  /** Question types allowed, e.g. ['reading', 'mcq'] for a reading paper. */
  types?: QuestionDoc['type'][];
  /** Paper styles allowed (default: the paper's format). */
  styles?: PaperStyle[];
  /** Syllabus topic numbers allowed, without the subject code: '20' covers 20.1, 20.2…; '13.1' is one topic. */
  topics?: string[];
}

/** A part of a paper with its own question pool, e.g. Section A Directed Writing. */
export interface PaperSection extends PaperFilter {
  name: string;
  /** Build the section to this many questions… */
  questions?: number;
  /** …or to this many marks. */
  marks?: number;
}

export interface PaperSpec extends PaperFilter {
  code: string;
  name: string;
  minutes: number;
  tier: Tier | 'all';
  format: PaperStyle;
  /** MCQ papers: number of questions. */
  questions?: number;
  /** Theory papers: total marks. */
  marks?: number;
  /** Papers in parts, built section by section in this order. Section filters fall back to the paper's. */
  sections?: PaperSection[];
}

type Random = () => number;

/** The paper a question belongs to (Paper 1/2 multiple choice, 3/4 theory, 6 practical). */
export function styleOf(question: QuestionDoc): PaperStyle {
  if (question.style) return question.style;
  return question.type === 'mcq' ? 'mcq' : 'theory';
}

/** The syllabus topic number of a topic id: '0417-20.1' → '20.1'. */
export function topicNumber(topicId: string): string {
  const dash = topicId.indexOf('-');
  return dash >= 0 ? topicId.slice(dash + 1) : topicId;
}

/** Whether a topic id falls under one of the listed topic numbers (no list = every topic). */
export function inTopics(topicId: string, topics?: readonly string[]): boolean {
  if (!topics) return true;
  const number = topicNumber(topicId);
  return topics.some((t) => number === t || number.startsWith(`${t}.`));
}

/** Whether a question fits a section (or the whole paper when no section is given). */
export function fitsPaper(paper: PaperSpec, question: QuestionDoc, section?: PaperSection): boolean {
  const types = section?.types ?? paper.types;
  const styles = section?.styles ?? paper.styles ?? [paper.format];
  const topics = section?.topics ?? paper.topics;
  return styles.includes(styleOf(question)) && (!types || types.includes(question.type)) && inTopics(question.topicId, topics);
}

/** Whether a question can appear anywhere on a paper (in at least one of its sections). */
export function paperAccepts(paper: PaperSpec, question: QuestionDoc): boolean {
  return paper.sections?.length ? paper.sections.some((s) => fitsPaper(paper, question, s)) : fitsPaper(paper, question);
}

/** The topic weights that apply to a paper: all of them, or only the topics the paper can use. */
export function paperWeights(paper: PaperSpec, weights: Record<string, number>): Record<string, number> {
  const lists = paper.sections?.length ? paper.sections.map((s) => s.topics ?? paper.topics) : [paper.topics];
  if (lists.some((list) => !list)) return weights;
  const topics = lists.flatMap((list) => list ?? []);
  return Object.fromEntries(Object.entries(weights).filter(([id]) => inTopics(id, topics)));
}

/** Deterministic random numbers (Park–Miller), e.g. so a printed worksheet rebuilds identically. */
export function seededRandom(seed: number): Random {
  let x = normaliseSeed(seed);
  return () => {
    x = (16807 * x) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

export function shuffle<T>(items: readonly T[], random: Random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Rough exam timing: ~45 s per MCQ, ~1.2 min per calculation mark, ~1.4 min per written mark. */
export function minutesFor(questions: readonly QuestionDoc[]): number {
  let minutes = 0;
  for (const q of questions) for (const part of q.parts) minutes += part.kind === 'mcq' ? 0.75 : part.kind === 'numeric' ? 1.2 * part.marks : 1.4 * part.marks;
  return Math.max(5, Math.round(minutes));
}

/** Core students see core questions; extended students see both tiers. */
export function forTier(questions: readonly QuestionDoc[], tier?: Tier): QuestionDoc[] {
  return tier === 'core' ? questions.filter((q) => q.tier === 'core') : [...questions];
}

/** Picks `count` questions, mixing question types, preferring ones not seen recently. */
export function pickMixed(pool: readonly QuestionDoc[], count: number, recent: ReadonlySet<string> = new Set(), random: Random = Math.random): QuestionDoc[] {
  const fresh = shuffle(pool.filter((q) => !recent.has(q.id)), random);
  const seen = shuffle(pool.filter((q) => recent.has(q.id)), random);
  const byType = new Map<string, QuestionDoc[]>();
  for (const q of [...fresh, ...seen]) {
    const list = byType.get(q.type) ?? [];
    list.push(q);
    byType.set(q.type, list);
  }
  const out: QuestionDoc[] = [];
  const queues = [...byType.values()];
  while (out.length < count && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next) out.push(next);
      if (out.length >= count) break;
    }
  }
  // Fresh questions first, then gentle → hard within the set.
  return out.sort((a, b) => Number(recent.has(a.id)) - Number(recent.has(b.id)) || a.difficulty - b.difficulty);
}

export interface PickOptions {
  topicIds?: readonly string[];
  tier?: Tier;
  count?: number;
  recent?: ReadonlySet<string>;
  difficulty?: readonly [number, number];
  random?: Random;
}

function filterPool(bank: readonly QuestionDoc[], options: PickOptions): QuestionDoc[] {
  const topics = options.topicIds && options.topicIds.length > 0 ? new Set(options.topicIds) : null;
  const [low, high] = options.difficulty ?? [1, 5];
  return forTier(bank, options.tier).filter((q) => (!topics || topics.has(q.topicId)) && q.difficulty >= low && q.difficulty <= high);
}

/** Topic practice: 10 questions of mixed types. */
export function pickTopicSet(bank: readonly QuestionDoc[], options: PickOptions): QuestionDoc[] {
  return pickMixed(filterPool(bank, options), options.count ?? 10, options.recent, options.random);
}

/** Quick quiz: 10 auto-marked questions (~8 minutes). */
export function pickQuickQuiz(bank: readonly QuestionDoc[], options: PickOptions): QuestionDoc[] {
  return pickMixed(filterPool(bank, options).filter(isAutoMarked), options.count ?? 10, options.recent, options.random);
}

/** Worksheet: chosen topics, count, tier and difficulty. */
export function pickWorksheet(bank: readonly QuestionDoc[], options: PickOptions): QuestionDoc[] {
  return pickMixed(filterPool(bank, options), options.count ?? 12, new Set(), options.random);
}

export interface MockPlan {
  paper: PaperSpec;
  /** null until the bank covers enough of the syllabus. */
  questions: QuestionDoc[] | null;
  /** Share of the subject's topic weight that has at least one suitable question (0–1). */
  coverage: number;
  available: number;
  needed: number;
}

/** Allocates `total` slots across topics in proportion to weight (largest remainder). */
export function allocate(weights: Record<string, number>, total: number): Record<string, number> {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const sum = entries.reduce((s, [, w]) => s + w, 0) || 1;
  const raw = entries.map(([id, w]) => ({ id, exact: (w / sum) * total }));
  const out: Record<string, number> = {};
  let used = 0;
  for (const r of raw) {
    out[r.id] = Math.floor(r.exact);
    used += out[r.id];
  }
  for (const r of [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1)).slice(0, total - used)) out[r.id] += 1;
  return out;
}

/** A StudyFit mock paper matching the real paper's structure and topic weighting. */
export function planMock(bank: readonly QuestionDoc[], paper: PaperSpec, allWeights: Record<string, number>, random: Random = Math.random): MockPlan {
  const tier = paper.tier === 'all' ? undefined : paper.tier;
  const pool = forTier(bank, tier).filter((q) => paperAccepts(paper, q));
  const weights = paperWeights(paper, allWeights);
  const totalWeight = Object.values(weights).reduce((s, w) => s + w, 0) || 1;
  const covered = new Set(pool.map((q) => q.topicId));
  const coverage = Object.entries(weights).reduce((s, [id, w]) => s + (covered.has(id) ? w : 0), 0) / totalWeight;
  const needed = paper.format === 'mcq' ? paper.questions ?? 40 : paper.marks ?? 80;
  const available = paper.format === 'mcq' ? pool.length : pool.reduce((s, q) => s + totalMarks(q), 0);
  if (available < needed * 1.25 || coverage < 0.6) return { paper, questions: null, coverage, available, needed };

  const byTopic = new Map<string, QuestionDoc[]>();
  for (const q of shuffle(pool, random)) byTopic.set(q.topicId, [...(byTopic.get(q.topicId) ?? []), q]);
  const coveredWeights = Object.fromEntries(Object.entries(weights).filter(([id]) => byTopic.has(id)));
  const chosen: QuestionDoc[] = [];
  const taken = new Set<string>();
  const marksOf = (list: QuestionDoc[]) => list.reduce((s, q) => s + (paper.format === 'mcq' ? 1 : totalMarks(q)), 0);
  const target = allocate(coveredWeights, needed);
  for (const [topic, slots] of Object.entries(target)) {
    let got = 0;
    for (const q of byTopic.get(topic) ?? []) {
      if (got >= slots) break;
      chosen.push(q);
      taken.add(q.id);
      got += paper.format === 'mcq' ? 1 : totalMarks(q);
    }
  }
  for (const q of shuffle(pool, random)) {
    if (marksOf(chosen) >= needed) break;
    if (!taken.has(q.id)) {
      chosen.push(q);
      taken.add(q.id);
    }
  }
  return { paper, questions: chosen, coverage, available, needed };
}

function newId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return cryptoApi?.randomUUID?.() ?? `set-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createSet(input: {
  mode: SetMode;
  subject: SubjectCode;
  title: string;
  questions: readonly QuestionDoc[];
  topicIds?: string[];
  tier?: Tier;
  paperCode?: string;
  minutes?: number;
  id?: string;
  seeds?: number[];
}): QuestionSet {
  return {
    id: input.id ?? newId(),
    mode: input.mode,
    subject: input.subject,
    topicIds: input.topicIds ?? [...new Set(input.questions.map((q) => q.topicId))],
    title: input.title,
    items: input.questions.map((q, i) => ({ questionId: q.id, seed: input.seeds?.[i] ?? randomSeed(), topicId: q.topicId, marks: totalMarks(q) })),
    minutes: input.minutes ?? minutesFor(input.questions),
    createdAt: new Date().toISOString(),
    tier: input.tier,
    paperCode: input.paperCode,
  };
}
