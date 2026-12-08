import type { SupabaseClient } from '@supabase/supabase-js';
import { CLOUD_CACHE_PREFIX, STORAGE_KEYS } from '../constants';
import { addDays, todayISO } from '../dates';
import { blankProfile } from '../seed';
import type {
  CycleTest,
  CycleTestTask,
  DataMode,
  ExamPaper,
  ISODate,
  Profile,
  StudyFitData,
  StudySession,
  TopicMastery,
  UiState,
  WellnessLog,
} from '../types';
import {
  cycleTestFromRow,
  cycleTestToRow,
  examFromRow,
  examToRow,
  masteryFromRow,
  masteryToRow,
  profileFromRow,
  profileToRow,
  sessionFromRow,
  sessionToRpcArgs,
  taskFromRow,
  taskToRow,
  wellnessFromRow,
  wellnessToRow,
} from './mappers';

/**
 * Persistence boundary. The store mutates local state optimistically and
 * mirrors each change through this interface. Demo mode persists snapshots to
 * localStorage; cloud mode writes rows to Supabase under RLS.
 */
export interface StudyFitRepository {
  mode: DataMode;
  load(): Promise<StudyFitData | null>;
  /** Snapshot persistence (demo + offline cache). */
  persist(data: StudyFitData): void;
  saveProfile(profile: Profile): Promise<void>;
  /** Interface state (tour, spotlights). Best effort: failures never block the app. */
  saveUiState(state: UiState): Promise<void>;
  /**
   * Saves a finished session. Resolves with the stored version: in cloud mode the server
   * decides the final minutes, XP and date. Throws SyncRejectedError when the server
   * refuses the session (overlap, daily limit, invalid times); retrying won't help.
   */
  insertSession(session: StudySession): Promise<StudySession>;
  upsertMastery(rows: TopicMastery[]): Promise<void>;
  insertCycleTest(test: CycleTest, tasks: CycleTestTask[]): Promise<void>;
  deleteCycleTest(id: string): Promise<void>;
  replaceTasks(removeIds: string[], add: CycleTestTask[]): Promise<void>;
  updateTask(task: CycleTestTask): Promise<void>;
  upsertExam(exam: ExamPaper): Promise<void>;
  deleteExam(id: string): Promise<void>;
  upsertWellness(log: WellnessLog): Promise<void>;
}

// ── localStorage helpers ────────────────────────────────────────────────────

export function readJSON<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeJSON(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or disabled (private mode): the app keeps working in memory.
  }
}

function isStudyFitData(value: unknown): value is StudyFitData {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<StudyFitData>;
  return Boolean(v.profile && Array.isArray(v.sessions) && v.mastery && Array.isArray(v.tasks) && Array.isArray(v.exams) && v.wellness);
}

/** Fills fields added in later versions so older snapshots keep loading. */
function normalise(data: StudyFitData): StudyFitData {
  const base = blankProfile(data.profile.id);
  const profile: Profile & { supportLinks?: unknown } = { ...base, ...data.profile };
  delete profile.supportLinks; // support cards were removed; drop them from older snapshots
  return {
    ...data,
    profile,
    // Focus Lock fields arrived with StudyFit 1.1; older sessions simply weren't locked.
    sessions: data.sessions.map((session) => ({
      ...session,
      focusLock: Boolean(session.focusLock),
      distractionCount: Math.max(0, Math.round(session.distractionCount ?? 0)),
    })),
    cycleTests: data.cycleTests ?? [],
  };
}

// ── Demo (localStorage) ─────────────────────────────────────────────────────

export function createDemoRepository(): StudyFitRepository {
  const noop = async () => undefined;
  return {
    mode: 'demo',
    async load() {
      const stored = readJSON<unknown>(STORAGE_KEYS.demoData);
      return isStudyFitData(stored) ? normalise(stored) : null;
    },
    persist(data) {
      writeJSON(STORAGE_KEYS.demoData, data);
    },
    saveProfile: noop,
    saveUiState: noop,
    insertSession: async (session) => session,
    upsertMastery: noop,
    insertCycleTest: noop,
    deleteCycleTest: noop,
    replaceTasks: noop,
    updateTask: noop,
    upsertExam: noop,
    deleteExam: noop,
    upsertWellness: noop,
  };
}

// ── Cloud (Supabase) ────────────────────────────────────────────────────────

const PAGE = 1000;

interface PageResult {
  data: unknown[] | null;
  error: { message: string } | null;
}

async function fetchAll(build: (from: number, to: number) => PromiseLike<PageResult>): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

function check(result: { error: { message: string } | null }) {
  if (result.error) throw new Error(result.error.message);
}

/** The server refused a write on purpose (validation, limits, permissions). Retrying won't help. */
export class SyncRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncRejectedError';
  }
}

// Postgres error classes that mean "rejected by design" rather than "try again later":
// raised exceptions (P0001), bad input (22), constraint violations (23), auth (28), privileges (42501).
const REJECTION_CODES = /^(P0001|22|23|28|42501)/;

function toSyncError(error: { message: string; code?: string }): Error {
  return error.code && REJECTION_CODES.test(error.code) ? new SyncRejectedError(error.message) : new Error(error.message);
}

/** Keeps profiles.timezone in step with this device, so the server's "today" matches the app's. */
function syncTimezone(supabase: SupabaseClient, userId: string, row: Record<string, unknown>): void {
  if (!('timezone' in row)) return; // database predates the time zone column
  let zone = '';
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return;
  }
  if (!zone || row.timezone === zone) return;
  supabase
    .from('profiles')
    .update({ timezone: zone })
    .eq('id', userId)
    .then(
      () => undefined,
      () => undefined, // best effort: the server falls back to the stored zone
    );
}

export function cloudCacheKey(userId: string): string {
  return `${CLOUD_CACHE_PREFIX}${userId}`;
}

export function createCloudRepository(supabase: SupabaseClient, userId: string): StudyFitRepository {
  return {
    mode: 'cloud',

    async load() {
      const since: ISODate = addDays(todayISO(), -400);

      const profileResult = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
      check(profileResult);
      let profileRow = profileResult.data as Record<string, unknown> | null;
      if (!profileRow) {
        // Projects created before the signup trigger existed: create the row now.
        const fresh = profileToRow(blankProfile(userId));
        const inserted = await supabase.from('profiles').upsert(fresh).select('*').single();
        check(inserted);
        profileRow = inserted.data as Record<string, unknown>;
      }
      syncTimezone(supabase, userId, profileRow);

      const [sessions, mastery, tests, tasks, exams, wellness] = await Promise.all([
        fetchAll((from, to) =>
          supabase.from('study_sessions').select('*').eq('user_id', userId).gte('session_date', since).order('started_at').range(from, to),
        ),
        fetchAll((from, to) => supabase.from('topic_mastery').select('*').eq('user_id', userId).range(from, to)),
        fetchAll((from, to) => supabase.from('cycle_tests').select('*').eq('user_id', userId).order('test_date').range(from, to)),
        fetchAll((from, to) =>
          supabase
            .from('cycle_test_tasks')
            .select('*')
            .eq('user_id', userId)
            .order('scheduled_date')
            .order('sort_order')
            .range(from, to),
        ),
        fetchAll((from, to) => supabase.from('exam_schedules').select('*').eq('user_id', userId).order('exam_date').range(from, to)),
        fetchAll((from, to) =>
          supabase.from('wellness_logs').select('*').eq('user_id', userId).gte('log_date', since).range(from, to),
        ),
      ]);

      const masteryMap: Record<string, TopicMastery> = {};
      for (const row of mastery) {
        const m = masteryFromRow(row);
        masteryMap[m.topicId] = m;
      }
      const wellnessMap: Record<ISODate, WellnessLog> = {};
      for (const row of wellness) {
        const log = wellnessFromRow(row);
        wellnessMap[log.date] = log;
      }

      // Practice XP per day (best effort: the app still loads if this fails).
      const bonusXp: Record<ISODate, number> = {};
      const bonus = await supabase.rpc('get_bonus_xp', { p_since: since });
      if (!bonus.error) for (const row of (bonus.data ?? []) as { day: string; xp: number }[]) bonusXp[row.day] = Number(row.xp) || 0;

      return {
        profile: profileFromRow(profileRow),
        sessions: sessions.map(sessionFromRow),
        mastery: masteryMap,
        cycleTests: tests.map(cycleTestFromRow),
        tasks: tasks.map(taskFromRow),
        exams: exams.map(examFromRow),
        wellness: wellnessMap,
        bonusXp,
      };
    },

    persist(data) {
      writeJSON(cloudCacheKey(userId), data);
    },

    async saveProfile(profile) {
      const { id, ...row } = profileToRow(profile);
      check(await supabase.from('profiles').update(row).eq('id', id as string));
    },

    async saveUiState(state) {
      check(await supabase.from('profiles').update({ ui_state: state }).eq('id', userId));
    },

    async insertSession(session) {
      const { data, error } = await supabase.rpc('log_study_session', sessionToRpcArgs(session));
      if (error) throw toSyncError(error);
      const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
      if (!row) throw new Error('The server did not return the saved session.');
      return sessionFromRow(row);
    },

    async upsertMastery(rows) {
      if (rows.length === 0) return;
      check(
        await supabase
          .from('topic_mastery')
          .upsert(rows.map((m) => masteryToRow(m, userId)), { onConflict: 'user_id,topic_id' }),
      );
    },

    async insertCycleTest(test, tasks) {
      check(await supabase.from('cycle_tests').insert(cycleTestToRow(test, userId)));
      if (tasks.length > 0) {
        check(await supabase.from('cycle_test_tasks').insert(tasks.map((task) => taskToRow(task, userId))));
      }
    },

    async deleteCycleTest(id) {
      check(await supabase.from('cycle_tests').delete().eq('id', id).eq('user_id', userId));
    },

    async replaceTasks(removeIds, add) {
      if (removeIds.length > 0) {
        check(await supabase.from('cycle_test_tasks').delete().in('id', removeIds).eq('user_id', userId));
      }
      if (add.length > 0) {
        check(await supabase.from('cycle_test_tasks').insert(add.map((task) => taskToRow(task, userId))));
      }
    },

    async updateTask(task) {
      check(
        await supabase
          .from('cycle_test_tasks')
          .update({ completed: task.completed, completed_at: task.completedAt })
          .eq('id', task.id)
          .eq('user_id', userId),
      );
    },

    async upsertExam(exam) {
      check(await supabase.from('exam_schedules').upsert(examToRow(exam, userId)));
    },

    async deleteExam(id) {
      check(await supabase.from('exam_schedules').delete().eq('id', id).eq('user_id', userId));
    },

    async upsertWellness(log) {
      // Conflict on the natural key (user, day); keep whichever row id already exists.
      const { id: _localId, ...row } = wellnessToRow(log, userId);
      check(await supabase.from('wellness_logs').upsert(row, { onConflict: 'user_id,log_date' }));
    },
  };
}

export function readCloudCache(userId: string): StudyFitData | null {
  const cached = readJSON<unknown>(cloudCacheKey(userId));
  return isStudyFitData(cached) ? normalise(cached) : null;
}
