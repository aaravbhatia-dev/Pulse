import { getSupabaseBrowserClient } from './supabase/client';

/**
 * Product events counted by public.track_event(). Stored per student per day under a
 * hashed id, with no content, so StudyFit can see what helps without tracking anyone.
 */
export type TrackedEvent =
  | 'app_open'
  | 'session_saved'
  | 'checkin'
  | 'squad_view'
  | 'question_set'
  | 'flashcards'
  | 'mock_paper'
  | 'worksheet'
  | 'quiz';

const sentThisVisit = new Set<TrackedEvent>();

/** Counts an event in cloud mode. Fire-and-forget: it never blocks or breaks the UI. */
export function trackEvent(event: TrackedEvent, options: { oncePerVisit?: boolean } = {}): void {
  if (typeof window === 'undefined') return;
  if (options.oncePerVisit) {
    if (sentThisVisit.has(event)) return;
    sentThisVisit.add(event);
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  supabase.rpc('track_event', { p_event: event }).then(
    () => undefined,
    () => undefined,
  );
}
