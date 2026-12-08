import { getSupabaseBrowserClient } from './supabase/client';
import type { DataMode, SubjectCode } from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Phase 8F: topic summaries. Written in advance (like the question bank) as JSON in
// content/summaries/<subject>/<topic>.json, imported by an admin, reviewed, then live.
// Students read live summaries from the database. Demo mode (and signed-in students
// before anything is approved) reads the bundled files directly.
// ─────────────────────────────────────────────────────────────────────────────

export interface SummaryContent {
  keyPoints?: string[];
  definitions?: { term: string; meaning: string }[];
  formulas?: { name: string; formula: string; units?: string }[];
  commonMistakes?: string[];
}

export interface TopicSummary {
  id: string;
  subject: SubjectCode;
  topicId: string;
  title: string;
  content: SummaryContent;
}

/** Bundled summaries (content/summaries). Empty until the content session writes them. */
export const BUNDLED_SUMMARIES: TopicSummary[] = [];

const cache = new Map<string, TopicSummary | null>();

export async function getTopicSummary(mode: DataMode, topicId: string): Promise<TopicSummary | null> {
  if (cache.has(topicId)) return cache.get(topicId) ?? null;
  const bundled = BUNDLED_SUMMARIES.find((s) => s.topicId === topicId) ?? null;
  const supabase = mode === 'cloud' ? getSupabaseBrowserClient() : null;
  if (!supabase) {
    cache.set(topicId, bundled);
    return bundled;
  }
  const { data, error } = await supabase.from('topic_summaries').select('id, subject, topic_id, title, content').eq('topic_id', topicId).eq('status', 'live').maybeSingle();
  if (error || !data) {
    cache.set(topicId, bundled);
    return bundled;
  }
  const row = data as Record<string, unknown>;
  const summary: TopicSummary = {
    id: String(row.id),
    subject: String(row.subject) as SubjectCode,
    topicId: String(row.topic_id),
    title: String(row.title),
    content: (row.content && typeof row.content === 'object' ? row.content : {}) as SummaryContent,
  };
  cache.set(topicId, summary);
  return summary;
}

export function summaryIsEmpty(content: SummaryContent): boolean {
  return !content.keyPoints?.length && !content.definitions?.length && !content.formulas?.length && !content.commonMistakes?.length;
}
