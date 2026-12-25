import type { SubjectCode } from '@/lib/types';

/**
 * Starter flashcards: one deck per syllabus topic, written for StudyFit (original summaries,
 * not copied from any textbook or past paper). Each subject's cards live in <subject>.json as
 * { "<topic number>": [[front, back, keyTerms?], …] } and load only when the library opens.
 *
 * Card keys are "starter:<topic id>:<index>", so never reorder or delete cards in a published
 * topic: fix a card in place, or add new cards at the end.
 */
export type StarterCardTuple = [front: string, back: string, keyTerms?: string[]];
export type TopicCards = Record<string, StarterCardTuple[]>;

type Loader = () => Promise<{ default: unknown }>;

const LOADERS: Record<SubjectCode, Loader> = {
  '0580': () => import('./0580.json'),
  '0607': () => import('./0607.json'),
  '0625': () => import('./0625.json'),
  '0620': () => import('./0620.json'),
  '0610': () => import('./0610.json'),
  '0417': () => import('./0417.json'),
  '0450': () => import('./0450.json'),
  '0500': () => import('./0500.json'),
  '0520': () => import('./0520.json'),
  '0530': () => import('./0530.json'),
};

export async function loadStarterCards(subject: SubjectCode): Promise<TopicCards> {
  const mod = await LOADERS[subject]();
  return mod.default as TopicCards;
}

export const starterDeckKey = (topicId: string): string => `starter:${topicId}`;
export const starterCardKey = (topicId: string, index: number): string => `starter:${topicId}:${index}`;
