import { BUNDLED_SUBJECTS, loadBundledFiles } from '@/content/qbank';
import { todayISO } from '@/lib/dates';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import type { DataMode, SubjectCode } from '@/lib/types';
import { checkBank } from './checks';
import { markAttempt } from './marking';
import { subjectReference } from './reference';
import { fromRow, toRow, type QuestionRow } from './split';
import type { AttemptResult, PartResponse, QualityReport, QuestionAttempt, QuestionDoc, QuestionStatus } from './types';
import { validateFile, validateQuestion } from './validate';

/**
 * Where questions and attempts live. Demo mode: content bundled with the app, marked on the
 * device, attempts in localStorage. Signed in: live questions from the bank, marked and paid
 * by submit_question_attempt (the server's verdict and XP are final).
 */

const ATTEMPTS_KEY = 'studyfit_qattempts_v1';
// Signed in, before a subject's questions are approved into the bank: the bundled questions are
// practised on the device (marked locally, no question XP; the server keeps score for live ones).
const PREVIEW_ATTEMPTS_KEY = 'studyfit_qattempts_preview_v1';
const previewIds = new Set<string>();
const MAX_LOCAL_ATTEMPTS = 1000;
const QUESTION_COLUMNS = 'id, subject, topic_id, subtopic, tier, type, marks, difficulty, command_words, content, answer, mark_scheme, diagram, template, status';

const bankCache = new Map<string, Promise<QuestionDoc[]>>();

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}

export function newAttemptId(): string {
  return newId();
}

async function bundledQuestions(subject: SubjectCode): Promise<QuestionDoc[]> {
  const files = await loadBundledFiles(subject);
  const questions: QuestionDoc[] = [];
  for (const file of files) {
    const result = validateFile(file);
    if (result.errors.length > 0) console.warn(`[qbank] ${file.topicId}: ${result.errors.length} invalid question(s) skipped`, result.errors);
    questions.push(...result.questions.filter((q) => validateQuestion(q).errors.length === 0));
  }
  return questions;
}

async function liveQuestions(subject: SubjectCode): Promise<QuestionDoc[]> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from('question_bank').select(QUESTION_COLUMNS).eq('subject', subject).eq('status', 'live').order('id').limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => fromRow(row as Record<string, unknown>));
}

/** Questions a student can practise for a subject (cached for the visit). */
export function getBank(mode: DataMode, subject: SubjectCode): Promise<QuestionDoc[]> {
  const key = `${mode}:${subject}`;
  let cached = bankCache.get(key);
  if (!cached) {
    const load = async (): Promise<QuestionDoc[]> => {
      if (mode === 'demo') return bundledQuestions(subject);
      const live = await liveQuestions(subject);
      if (live.length > 0 || !hasBundledContent(subject)) return live;
      const bundled = await bundledQuestions(subject);
      for (const q of bundled) previewIds.add(q.id);
      return bundled;
    };
    cached = load().catch((error: unknown) => {
      bankCache.delete(key);
      throw error;
    });
    bankCache.set(key, cached);
  }
  return cached;
}

export function invalidateBank(): void {
  bankCache.clear();
}

export function hasBundledContent(subject: SubjectCode): boolean {
  return BUNDLED_SUBJECTS.includes(subject);
}

// ── Attempts ─────────────────────────────────────────────────────────────────

function readLocalAttempts(key: string = ATTEMPTS_KEY): QuestionAttempt[] {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as QuestionAttempt[]) : [];
  } catch {
    return [];
  }
}

function writeLocalAttempts(attempts: QuestionAttempt[], key: string = ATTEMPTS_KEY): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(attempts.slice(-MAX_LOCAL_ATTEMPTS)));
  } catch {
    // Storage full: older attempts simply aren't remembered.
  }
}

export interface SubmitInput {
  mode: DataMode;
  attemptId: string;
  question: QuestionDoc;
  seed: number;
  responses: PartResponse[];
  setId: string | null;
  timeMs: number | null;
}

/** Free text stays on the device; the server only needs choices, values and ticked marks. */
function serverResponses(responses: PartResponse[]): Record<string, unknown>[] {
  return responses.map((r) => {
    const out: Record<string, unknown> = {};
    if (typeof r?.choice === 'number') out.choice = r.choice;
    if (typeof r?.value === 'string') out.value = r.value.slice(0, 40);
    if (typeof r?.selfMarks === 'number') out.selfMarks = r.selfMarks;
    return out;
  });
}

export async function submitAttempt(input: SubmitInput): Promise<AttemptResult> {
  const preview = input.mode !== 'demo' && previewIds.has(input.question.id);
  if (input.mode === 'demo' || preview) {
    const key = preview ? PREVIEW_ATTEMPTS_KEY : ATTEMPTS_KEY;
    const today = todayISO();
    const attempts = readLocalAttempts(key);
    const existing = attempts.find((a) => a.id === input.attemptId);
    const xpEarnedToday = attempts.filter((a) => a.date === today).reduce((s, a) => s + a.xp, 0) - (existing?.xp ?? 0);
    const marked = markAttempt(input.question, input.seed, input.responses, { id: input.attemptId, date: today, xpEarnedToday });
    const result = preview ? { ...marked, xp: 0 } : marked;
    if (!existing) {
      attempts.push({
        id: input.attemptId,
        questionId: input.question.id,
        subject: input.question.subject,
        topicId: input.question.topicId,
        seed: input.seed,
        marksAwarded: result.marksAwarded,
        maxMarks: result.maxMarks,
        xp: result.xp,
        date: today,
        at: new Date().toISOString(),
        setId: input.setId,
      });
      writeLocalAttempts(attempts, key);
    }
    return existing ? { ...result, xp: existing.xp } : result;
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Not connected');
  const { data, error } = await supabase.rpc('submit_question_attempt', {
    p_id: input.attemptId,
    p_question_id: input.question.id,
    p_seed: input.seed,
    p_responses: serverResponses(input.responses),
    p_time_ms: input.timeMs,
    p_set_id: input.setId,
  });
  if (error) throw new Error(error.message);
  return data as AttemptResult;
}

export async function listAttempts(mode: DataMode, subject?: SubjectCode): Promise<QuestionAttempt[]> {
  if (mode === 'demo') return readLocalAttempts().filter((a) => !subject || a.subject === subject);
  const preview = readLocalAttempts(PREVIEW_ATTEMPTS_KEY).filter((a) => !subject || a.subject === subject);
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return preview;
  const since = new Date(Date.now() - 180 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from('question_attempts')
    .select('id, question_id, seed, marks_awarded, max_marks, xp, attempt_date, created_at, set_id, question_bank(subject, topic_id)')
    .gte('created_at', since)
    .order('created_at')
    .limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((row) => {
      const r = row as Record<string, unknown>;
      const q = (Array.isArray(r.question_bank) ? r.question_bank[0] : r.question_bank) as { subject?: SubjectCode; topic_id?: string } | null;
      return {
        id: String(r.id),
        questionId: String(r.question_id),
        subject: q?.subject ?? null,
        topicId: q?.topic_id ?? null,
        seed: Number(r.seed) || 1,
        marksAwarded: Number(r.marks_awarded) || 0,
        maxMarks: Number(r.max_marks) || 0,
        xp: Number(r.xp) || 0,
        date: String(r.attempt_date),
        at: String(r.created_at),
        setId: (r.set_id as string | null) ?? null,
      };
    })
    .filter((a) => !subject || a.subject === subject || a.subject === null)
    .concat(preview);
}

export type ReportReason = 'wrong_answer' | 'unclear' | 'typo' | 'diagram' | 'other';

export async function reportQuestion(mode: DataMode, questionId: string, reason: ReportReason, note: string): Promise<'sent' | 'demo'> {
  if (mode === 'demo') return 'demo';
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Not connected');
  const { error } = await supabase.rpc('report_question', { p_question_id: questionId, p_reason: reason, p_note: note || null });
  if (error) throw new Error(error.message);
  return 'sent';
}

// ── Admin (RLS allows admins only) ───────────────────────────────────────────

export interface AdminQuestion {
  doc: QuestionDoc;
  status: QuestionStatus;
  quality: Partial<QualityReport>;
  reportCount: number;
  updatedAt: string;
  reviewedAt: string | null;
}

export async function adminListQuestions(subject?: SubjectCode): Promise<AdminQuestion[]> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return [];
  let query = supabase.from('question_bank').select(`${QUESTION_COLUMNS}, quality, report_count, updated_at, reviewed_at`).order('id').limit(5000);
  if (subject) query = query.eq('subject', subject);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      doc: fromRow(r),
      status: r.status as QuestionStatus,
      quality: (r.quality ?? {}) as Partial<QualityReport>,
      reportCount: Number(r.report_count) || 0,
      updatedAt: String(r.updated_at),
      reviewedAt: (r.reviewed_at as string | null) ?? null,
    };
  });
}

export async function adminSetStatus(ids: string[], status: QuestionStatus): Promise<number> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || ids.length === 0) return 0;
  const { data, error } = await supabase.from('question_bank').update({ status }).in('id', ids).select('id');
  if (error) throw new Error(error.message);
  invalidateBank();
  return data?.length ?? 0;
}

export async function adminSaveQuestion(doc: QuestionDoc): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Not connected');
  const { errors } = validateQuestion(doc);
  if (errors.length > 0) throw new Error(errors.join('; '));
  const row = toRow(doc);
  const quality = checkBank([doc]).get(doc.id);
  const { error } = await supabase
    .from('question_bank')
    .update({
      subtopic: row.subtopic, tier: row.tier, type: row.type, marks: row.marks, difficulty: row.difficulty, command_words: row.command_words,
      content: row.content, answer: row.answer, mark_scheme: row.mark_scheme, diagram: row.diagram, template: row.template, quality,
    })
    .eq('id', doc.id);
  if (error) throw new Error(error.message);
  invalidateBank();
}

export interface OpenReport {
  id: string;
  questionId: string;
  reason: ReportReason;
  note: string | null;
  createdAt: string;
}

export async function adminOpenReports(): Promise<OpenReport[]> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from('question_reports').select('id, question_id, reason, note, created_at').eq('status', 'open').order('created_at').limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ id: r.id as string, questionId: r.question_id as string, reason: r.reason as ReportReason, note: (r.note as string | null) ?? null, createdAt: r.created_at as string }));
}

export async function adminCloseReports(questionId: string, status: 'resolved' | 'dismissed'): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  const { error } = await supabase.from('question_reports').update({ status }).eq('question_id', questionId).eq('status', 'open');
  if (error) throw new Error(error.message);
}

async function importHash(row: QuestionRow): Promise<string> {
  const { status: _status, ...content } = row;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(content)));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export interface BundledSummary {
  subject: SubjectCode;
  questions: QuestionDoc[];
  failing: number;
}

export async function bundledContentSummary(): Promise<BundledSummary[]> {
  const out: BundledSummary[] = [];
  for (const subject of BUNDLED_SUBJECTS) {
    const questions = await bundledQuestions(subject);
    const reports = checkBank(questions);
    out.push({ subject, questions, failing: [...reports.values()].filter((r) => !r.passed).length });
  }
  return out;
}

/** Syncs the content that ships with the app into the bank (new → draft; changed live → review). */
export async function adminImportBundled(): Promise<{ inserted: number; updated: number; unchanged: number }> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Not connected');
  const totals = { inserted: 0, updated: 0, unchanged: 0 };
  for (const subject of BUNDLED_SUBJECTS) {
    const questions = await bundledQuestions(subject);
    const reports = checkBank(questions);
    const rows = await Promise.all(
      questions.map(async (q) => {
        const row = toRow(q);
        return { ...row, status: undefined, quality: reports.get(q.id), import_hash: await importHash(row) };
      }),
    );
    const weights = Object.entries(subjectReference(subject)?.topicWeights ?? {}).map(([topic_id, weight]) => ({ subject, topic_id, weight }));
    const { data, error } = await supabase.rpc('admin_import_questions', { p_rows: rows, p_weights: weights });
    if (error) throw new Error(error.message);
    const counts = data as typeof totals;
    totals.inserted += counts.inserted;
    totals.updated += counts.updated;
    totals.unchanged += counts.unchanged;
  }
  invalidateBank();
  return totals;
}
