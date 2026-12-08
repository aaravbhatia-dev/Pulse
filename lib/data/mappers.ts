import { isSubjectCode } from '../syllabus';
import type {
  ActivityItem,
  ActivityKind,
  ActivityMeta,
  CycleTest,
  CycleTestTask,
  ExamPaper,
  ExamSeries,
  Intensity,
  MarkLossTag,
  Mood,
  Profile,
  Rag,
  StudySession,
  SubjectCode,
  TaskKind,
  TopicMastery,
  UiState,
  WellnessLog,
} from '../types';

// Row shapes returned by PostgREST (snake_case). Numeric columns arrive as numbers.
type Row = Record<string, unknown>;

const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const num = (value: unknown, fallback = 0): number => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
};
const numOrNull = (value: unknown): number | null => (value == null ? null : num(value));
const strOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const arr = <T = string>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const subjects = (value: unknown): SubjectCode[] => arr(value).filter(isSubjectCode);

// ── profiles ────────────────────────────────────────────────────────────────
export function profileFromRow(row: Row): Profile {
  return {
    id: str(row.id),
    displayName: str(row.display_name, 'Student'),
    avatarColor: str(row.avatar_color, '#3B82F6'),
    subjects: subjects(row.subjects),
    examSeries: (str(row.exam_series, 'may_june') as ExamSeries),
    examYear: num(row.exam_year, new Date().getFullYear() + 1),
    dailyFocusGoal: num(row.daily_focus_goal, 90),
    theme: row.theme === 'light' ? 'light' : 'dark',
    onboarded: Boolean(row.onboarded),
    createdAt: str(row.created_at, new Date().toISOString()),
    uiState: uiStateFromJson(row.ui_state),
  };
}

/** profiles.ui_state (Phase 2B). Unknown keys are dropped; a missing column reads as empty. */
export function uiStateFromJson(value: unknown): UiState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const state: UiState = {};
  if (typeof raw.tourSeenAt === 'string') state.tourSeenAt = raw.tourSeenAt;
  if (Array.isArray(raw.spotlights)) state.spotlights = raw.spotlights.filter((id): id is string => typeof id === 'string').slice(0, 40);
  return state;
}

export function profileToRow(profile: Profile): Row {
  return {
    id: profile.id,
    display_name: profile.displayName.trim().slice(0, 40) || 'Student',
    avatar_color: profile.avatarColor,
    subjects: profile.subjects,
    exam_series: profile.examSeries,
    exam_year: profile.examYear,
    daily_focus_goal: profile.dailyFocusGoal,
    theme: profile.theme,
    onboarded: profile.onboarded,
  };
}

// ── study_sessions ──────────────────────────────────────────────────────────
export function sessionFromRow(row: Row): StudySession {
  return {
    id: str(row.id),
    subject: str(row.subject) as SubjectCode,
    topicId: strOrNull(row.topic_id),
    intensity: str(row.intensity, 'warmup') as Intensity,
    plannedMinutes: num(row.planned_minutes),
    actualMinutes: num(row.actual_minutes),
    startedAt: str(row.started_at),
    endedAt: str(row.ended_at),
    date: str(row.session_date),
    confidence: strOrNull(row.confidence) as Rag | null,
    paperScore: numOrNull(row.paper_score),
    markLossTags: arr<MarkLossTag>(row.mark_loss_tags),
    debriefCompleted: Boolean(row.debrief_completed),
    xpEarned: num(row.xp_earned),
    taskId: strOrNull(row.task_id),
    source: row.source === 'manual' ? 'manual' : 'timer',
    focusLock: Boolean(row.focus_lock),
    distractionCount: Math.max(0, Math.round(num(row.distraction_count))),
  };
}

export function sessionToRow(session: StudySession, userId: string): Row {
  return {
    id: session.id,
    user_id: userId,
    subject: session.subject,
    topic_id: session.topicId,
    intensity: session.intensity,
    planned_minutes: Math.min(240, Math.max(1, Math.round(session.plannedMinutes))),
    actual_minutes: Math.min(600, Math.max(0, Math.round(session.actualMinutes))),
    started_at: session.startedAt,
    ended_at: session.endedAt,
    session_date: session.date,
    confidence: session.confidence,
    paper_score: session.paperScore,
    mark_loss_tags: session.markLossTags,
    debrief_completed: session.debriefCompleted,
    xp_earned: session.xpEarned,
    task_id: session.taskId,
    source: session.source,
    focus_lock: Boolean(session.focusLock),
    distraction_count: Math.min(999, Math.max(0, Math.round(session.distractionCount ?? 0))),
  };
}

/** Arguments for public.log_study_session(). The server re-validates every field and has the final say. */
export function sessionToRpcArgs(session: StudySession): Row {
  return {
    p_id: session.id,
    p_subject: session.subject,
    p_topic_id: session.topicId,
    p_intensity: session.intensity,
    p_planned_minutes: Math.min(240, Math.max(1, Math.round(session.plannedMinutes))),
    p_actual_minutes: Math.max(0, Math.round(session.actualMinutes)),
    p_started_at: session.startedAt,
    p_ended_at: session.endedAt,
    p_source: session.source,
    p_task_id: session.taskId,
    p_focus_lock: Boolean(session.focusLock),
    p_distraction_count: Math.min(999, Math.max(0, Math.round(session.distractionCount ?? 0))),
    p_debrief_completed: session.debriefCompleted,
    p_confidence: session.confidence,
    p_paper_score: session.paperScore,
    p_mark_loss_tags: session.markLossTags,
  };
}

// ── topic_mastery ───────────────────────────────────────────────────────────
export function masteryFromRow(row: Row): TopicMastery {
  const tags = row.error_tags && typeof row.error_tags === 'object' ? (row.error_tags as TopicMastery['errorTags']) : {};
  return {
    topicId: str(row.topic_id),
    subject: str(row.subject) as SubjectCode,
    rag: (str(row.rag, 'amber') as Rag),
    errorCount: num(row.error_count),
    errorTags: tags,
    reviewCount: num(row.review_count),
    ease: num(row.ease, 2.3),
    intervalDays: num(row.interval_days),
    lastReviewedAt: strOrNull(row.last_reviewed_at),
    nextReviewOn: strOrNull(row.next_review_on),
  };
}

export function masteryToRow(m: TopicMastery, userId: string): Row {
  return {
    user_id: userId,
    topic_id: m.topicId,
    subject: m.subject,
    rag: m.rag,
    error_count: m.errorCount,
    error_tags: m.errorTags,
    review_count: m.reviewCount,
    ease: m.ease,
    interval_days: m.intervalDays,
    last_reviewed_at: m.lastReviewedAt,
    next_review_on: m.nextReviewOn,
  };
}

// ── cycle_tests / cycle_test_tasks ──────────────────────────────────────────
export function cycleTestFromRow(row: Row): CycleTest {
  return {
    id: str(row.id),
    name: str(row.name),
    testDate: str(row.test_date),
    subjects: subjects(row.subjects),
    topicIds: arr(row.topic_ids),
    dailyMinutes: num(row.daily_minutes, 60),
    restDates: arr(row.rest_dates),
    createdAt: str(row.created_at),
  };
}

export function cycleTestToRow(test: CycleTest, userId: string): Row {
  return {
    id: test.id,
    user_id: userId,
    name: test.name,
    test_date: test.testDate,
    subjects: test.subjects,
    topic_ids: test.topicIds,
    daily_minutes: test.dailyMinutes,
    rest_dates: test.restDates,
  };
}

export function taskFromRow(row: Row): CycleTestTask {
  return {
    id: str(row.id),
    cycleTestId: str(row.cycle_test_id),
    date: str(row.scheduled_date),
    subject: str(row.subject) as SubjectCode,
    topicId: strOrNull(row.topic_id),
    kind: str(row.kind, 'review') as TaskKind,
    intensity: str(row.intensity, 'warmup') as Intensity,
    minutes: num(row.minutes, 25),
    title: str(row.title),
    order: num(row.sort_order),
    completed: Boolean(row.completed),
    completedAt: strOrNull(row.completed_at),
  };
}

export function taskToRow(task: CycleTestTask, userId: string): Row {
  return {
    id: task.id,
    cycle_test_id: task.cycleTestId,
    user_id: userId,
    scheduled_date: task.date,
    subject: task.subject,
    topic_id: task.topicId,
    kind: task.kind,
    intensity: task.intensity,
    minutes: task.minutes,
    title: task.title,
    sort_order: task.order,
    completed: task.completed,
    completed_at: task.completedAt,
  };
}

// ── exam_schedules ──────────────────────────────────────────────────────────
export function examFromRow(row: Row): ExamPaper {
  return {
    id: str(row.id),
    subject: str(row.subject) as SubjectCode,
    paperCode: str(row.paper_code),
    paperName: str(row.paper_name),
    date: str(row.exam_date),
    session: row.session === 'PM' ? 'PM' : 'AM',
    durationMinutes: num(row.duration_minutes, 60),
    kind: row.kind === 'mock' ? 'mock' : 'official',
    series: strOrNull(row.series) as ExamSeries | null,
    notes: strOrNull(row.notes),
  };
}

export function examToRow(exam: ExamPaper, userId: string): Row {
  return {
    id: exam.id,
    user_id: userId,
    subject: exam.subject,
    paper_code: exam.paperCode,
    paper_name: exam.paperName,
    exam_date: exam.date,
    session: exam.session,
    duration_minutes: exam.durationMinutes,
    kind: exam.kind,
    series: exam.series,
    notes: exam.notes,
  };
}

// ── wellness_logs ───────────────────────────────────────────────────────────
export function wellnessFromRow(row: Row): WellnessLog {
  return {
    id: str(row.id),
    date: str(row.log_date),
    sleepHours: numOrNull(row.sleep_hours),
    stress: numOrNull(row.stress),
    hydrationGlasses: num(row.hydration_glasses),
    mood: strOrNull(row.mood) as Mood | null,
    recoveryBreaks: num(row.recovery_breaks),
    checkedInAt: strOrNull(row.checked_in_at),
  };
}

export function wellnessToRow(log: WellnessLog, userId: string): Row {
  return {
    id: log.id,
    user_id: userId,
    log_date: log.date,
    sleep_hours: log.sleepHours,
    stress: log.stress,
    hydration_glasses: Math.min(20, Math.max(0, log.hydrationGlasses)),
    mood: log.mood,
    recovery_breaks: Math.min(50, Math.max(0, log.recoveryBreaks)),
    checked_in_at: log.checkedInAt,
  };
}

// ── activity_feed ───────────────────────────────────────────────────────────
export function activityFromRow(row: Row, myId: string): ActivityItem {
  const kudos = arr<Row>(row.activity_kudos);
  return {
    id: str(row.id),
    userId: str(row.user_id),
    kind: str(row.kind) as ActivityKind,
    meta: (row.meta && typeof row.meta === 'object' ? row.meta : {}) as ActivityMeta,
    createdAt: str(row.created_at, new Date().toISOString()),
    kudosCount: kudos.length,
    kudosByMe: kudos.some((k) => k.user_id === myId),
  };
}
