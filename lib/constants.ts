import type { ExamSeries, Intensity, MarkLossTag, Mood, Rag } from './types';

// ── Scoring (mirrors public.get_squad_leaderboard in supabase/schema.sql) ────
export const XP_PER_MINUTE = 1;
export const XP_PER_DEBRIEF = 25;
/** Awarded when a Focus Lock session runs to the end without the student leaving the app. */
export const XP_FOCUS_LOCK_BONUS = 25;
/** Leaving the app for less than this (notification shade, a stray tap) is not counted as a break. */
export const FOCUS_LOCK_GRACE_MS = 2000;
/** How long the Focus Lock exit button must be held. */
export const FOCUS_LOCK_HOLD_MS = 3000;
export const BALANCE_MULTIPLIER = 1.5;
export const ANTI_BURNOUT_CAP = 120;
/** Wellness points (0–100) needed to close the Wellness ring. */
export const WELLNESS_GOAL_POINTS = 80;
/** Focus target reduction on recovery days (sleep < 6h or stress ≥ 4). */
export const RECOVERY_REDUCTION = 0.25;
export const RECOVERY_SLEEP_THRESHOLD = 6;
export const RECOVERY_STRESS_THRESHOLD = 4;
/** Exam Taper Mode activates this many hours before a scheduled exam. */
export const TAPER_WINDOW_HOURS = 72;
export const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];
export const HYDRATION_GOAL = 6;
export const SLEEP_TARGET_HOURS = 8;

// ── Brand palette ───────────────────────────────────────────────────────────
export const COLORS = {
  focus: '#3B82F6',
  mastery: '#10B981',
  wellness: '#F59E0B',
  brand: '#FF5A36',
  red: '#EF4444',
  amber: '#F59E0B',
  green: '#10B981',
} as const;

export const RAG_META: Record<Rag, { label: string; short: string; color: string; hint: string }> = {
  red: { label: 'Needs work', short: 'Red', color: '#EF4444', hint: 'Shaky. Review again tomorrow.' },
  amber: { label: 'Getting there', short: 'Amber', color: '#F59E0B', hint: 'Mostly there. Revisit in a few days.' },
  green: { label: 'Exam ready', short: 'Green', color: '#10B981', hint: 'Solid. Spaced out to keep it fresh.' },
};

// ── Training modes ──────────────────────────────────────────────────────────
export const MODES: Record<Intensity, { label: string; minutes: number; blurb: string; detail: string }> = {
  warmup: {
    label: 'Warm-Up',
    minutes: 25,
    blurb: 'Redo list and a quick quiz',
    detail: 'Blurt the topic from memory, check your notes, then close the gaps.',
  },
  drill: {
    label: 'Drill',
    minutes: 45,
    blurb: 'One topic, exam-style questions',
    detail: 'Solve topical past-paper questions under light time pressure, then mark them against the mark scheme.',
  },
  match: {
    label: 'Match Sim',
    minutes: 90,
    blurb: 'A full paper, real timing',
    detail: 'Exam conditions: solve a full past paper in one sitting, no notes, strict timing. Mark it straight after.',
  },
};
export const INTENSITY_ORDER: Intensity[] = ['warmup', 'drill', 'match'];

export const MARK_LOSS_TAGS: { id: MarkLossTag; label: string; tip: string }[] = [
  { id: 'forgot_formula', label: 'Forgot formula', tip: 'Add it to a formula flashcard deck tonight.' },
  { id: 'misread_command_word', label: 'Misread command word', tip: 'Underline the command word before you start writing.' },
  { id: 'calculation_slip', label: 'Calculation slip', tip: 'Write every line of working and re-check units.' },
  { id: 'time_pressure', label: 'Time pressure', tip: 'Budget roughly a minute per mark and move on.' },
];

export const MOODS: { id: Mood; label: string }[] = [
  { id: 'energised', label: 'Energised' },
  { id: 'calm', label: 'Calm' },
  { id: 'okay', label: 'Okay' },
  { id: 'anxious', label: 'Anxious' },
  { id: 'drained', label: 'Drained' },
];

export const STRESS_LABELS = ['', 'Very low', 'Low', 'Moderate', 'High', 'Very high'] as const;

// ── Exam series windows (approximate Cambridge series dates) ────────────────
export const SERIES_META: Record<
  ExamSeries,
  { label: string; months: string; note: string; start: [number, number]; end: [number, number] }
> = {
  feb_march: { label: 'Feb/March', months: 'Late Feb – mid March', note: 'India only', start: [2, 20], end: [3, 15] },
  may_june: { label: 'May/June', months: 'Late April – mid June', note: 'Main global series', start: [4, 25], end: [6, 15] },
  oct_nov: { label: 'Oct/Nov', months: 'October – mid November', note: 'Autumn series', start: [10, 1], end: [11, 15] },
};

export const SESSION_TIMES: Record<'AM' | 'PM', { hour: number; minute: number; label: string }> = {
  AM: { hour: 9, minute: 0, label: '9:00' },
  PM: { hour: 13, minute: 30, label: '13:30' },
};

export const AVATAR_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#FF5A36', '#A855F7', '#EC4899', '#14B8A6', '#6366F1'];

export const FOCUS_GOAL_PRESETS = [60, 90, 120];

export const STORAGE_KEYS = {
  demoData: 'studyfit_demo_data_v1',
  demoSquads: 'studyfit_demo_squads_v1',
  activeSession: 'studyfit_active_session_v1',
  debriefDraft: 'studyfit_debrief_draft_v1',
  mode: 'studyfit_mode',
  theme: 'studyfit_theme',
  sound: 'studyfit_sound_v1',
  activeSquad: 'studyfit_active_squad',
  ringsPostedOn: 'studyfit_rings_posted_on',
  tourCompleted: 'studyfit_tour_completed',
  focusLeftAt: 'studyfit_focus_left_at',
  cycleReminders: 'studyfit_cycle_reminders_v1',
  storageMigrated: 'studyfit_storage_migrated_v1',
} as const;

/** Per-user offline cache of cloud data: `${CLOUD_CACHE_PREFIX}${userId}`. */
export const CLOUD_CACHE_PREFIX = 'studyfit_cloud_cache_v1_';

/**
 * Keys written by the app before it was renamed StudyFit. The inline boot script in
 * app/layout.tsx copies each one to its new name (once) so nobody loses demo data,
 * a running timer or their theme when they update.
 */
export const LEGACY_STORAGE_KEYS: [legacy: string, current: string][] = [
  ['pulse:demo:data:v1', STORAGE_KEYS.demoData],
  ['pulse:demo:squads:v1', STORAGE_KEYS.demoSquads],
  ['pulse:active-session:v1', STORAGE_KEYS.activeSession],
  ['pulse:debrief-draft:v1', STORAGE_KEYS.debriefDraft],
  ['pulse:mode', STORAGE_KEYS.mode],
  ['pulse:theme', STORAGE_KEYS.theme],
  ['pulse:sound:v1', STORAGE_KEYS.sound],
  ['pulse:active-squad', STORAGE_KEYS.activeSquad],
  ['pulse:rings-posted-on', STORAGE_KEYS.ringsPostedOn],
];
export const LEGACY_CLOUD_CACHE_PREFIX = 'pulse:cloud-cache:v1:';

/** Phase 8D: a student can be in at most this many squads (also enforced server-side). */
export const MAX_SQUADS = 5;
