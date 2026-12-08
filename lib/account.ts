import type { SupabaseClient } from '@supabase/supabase-js';
import type { StudyFitData } from './types';

/** Every table that holds a student's own rows, and the column that links it to them. */
const EXPORT_TABLES = [
  { key: 'profile', table: 'profiles', column: 'id' },
  { key: 'studySessions', table: 'study_sessions', column: 'user_id' },
  { key: 'topicMastery', table: 'topic_mastery', column: 'user_id' },
  { key: 'cycleTests', table: 'cycle_tests', column: 'user_id' },
  { key: 'cycleTestTasks', table: 'cycle_test_tasks', column: 'user_id' },
  { key: 'examSchedules', table: 'exam_schedules', column: 'user_id' },
  { key: 'wellnessLogs', table: 'wellness_logs', column: 'user_id' },
  { key: 'squadMemberships', table: 'squad_members', column: 'user_id' },
  { key: 'squadPosts', table: 'activity_feed', column: 'user_id' },
  { key: 'kudosGiven', table: 'activity_kudos', column: 'user_id' },
  { key: 'questionAttempts', table: 'question_attempts', column: 'user_id' },
  { key: 'flashcardDecks', table: 'flashcard_decks', column: 'owner_id' },
  { key: 'flashcardReviews', table: 'flashcard_reviews', column: 'user_id' },
  { key: 'flashcardBests', table: 'flashcard_bests', column: 'user_id' },
  { key: 'bonusXp', table: 'bonus_xp_days', column: 'user_id' },
  { key: 'notifications', table: 'notifications', column: 'user_id' },
  { key: 'pushSubscriptions', table: 'push_subscriptions', column: 'user_id' },
  { key: 'quizRoomsPlayed', table: 'quiz_players', column: 'user_id' },
  { key: 'quizAnswers', table: 'quiz_answers', column: 'user_id' },
] as const;

const PAGE = 1000;

/** Everything StudyFit stores about the signed-in student, as one JSON-ready object. */
export async function exportCloudData(supabase: SupabaseClient, userId: string): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {
    app: 'StudyFit',
    exportedAt: new Date().toISOString(),
    userId,
  };
  for (const { key, table, column } of EXPORT_TABLES) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase.from(table).select('*').eq(column, userId).range(from, from + PAGE - 1);
      if (error) throw new Error(`Couldn't read ${table}: ${error.message}`);
      const page = data ?? [];
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    result[key] = key === 'profile' ? (rows[0] ?? null) : rows;
  }
  return result;
}

export function exportDemoData(data: StudyFitData): Record<string, unknown> {
  return { app: 'StudyFit', exportedAt: new Date().toISOString(), mode: 'demo', data };
}

/** Saves a value as a pretty-printed .json download. */
export function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** When a requested deletion will happen (ISO timestamp), or null if none is pending. */
export async function deletionStatus(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.rpc('account_deletion_status');
  if (error) throw new Error(error.message);
  return typeof data === 'string' ? data : null;
}

/** Schedules the account for deletion in 7 days. Resolves with the deletion time. */
export async function requestDeletion(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.rpc('request_account_deletion');
  if (error) throw new Error(error.message);
  return String(data);
}

export async function cancelDeletion(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.rpc('cancel_account_deletion');
  if (error) throw new Error(error.message);
}
