// ─────────────────────────────────────────────────────────────────────────────
// StudyFit domain model
// Dates typed as ISODate are local calendar days in 'YYYY-MM-DD' form.
// Timestamps are ISO-8601 strings.
// ─────────────────────────────────────────────────────────────────────────────

export type SubjectCode = '0580' | '0607' | '0625' | '0620' | '0610' | '0417' | '0450' | '0500' | '0520' | '0530';
export type ExamSeries = 'feb_march' | 'may_june' | 'oct_nov';
export type Intensity = 'warmup' | 'drill' | 'match';
export type Rag = 'red' | 'amber' | 'green';
export type MarkLossTag = 'forgot_formula' | 'misread_command_word' | 'calculation_slip' | 'time_pressure';
export type Mood = 'energised' | 'calm' | 'okay' | 'anxious' | 'drained';
export type ThemeMode = 'dark' | 'light';
export type DataMode = 'demo' | 'cloud';
export type ISODate = string;
export type ExamSession = 'AM' | 'PM';
export type ExamKind = 'official' | 'mock';
export type TaskKind = 'learn' | 'review' | 'drill' | 'sim' | 'recap';
export type SessionSource = 'timer' | 'manual';

/** What a session runs besides the timer: a question set or a flashcard review. */
export type SessionContent =
  | {
      kind: 'questions';
      setId: string;
      /** e.g. "Quick quiz" or "Topic practice". */
      label?: string;
    }
  | {
      kind: 'flashcards';
      deckKey: string;
      mode: 'flip' | 'write';
      label?: string;
    };

export interface Profile {
  id: string;
  displayName: string;
  avatarColor: string;
  subjects: SubjectCode[];
  examSeries: ExamSeries;
  examYear: number;
  dailyFocusGoal: number;
  theme: ThemeMode;
  onboarded: boolean;
  createdAt: string;
  /** Interface state kept with the account (onboarding tour, feature spotlights). */
  uiState?: UiState;
}

/** Small, harmless interface state saved with the profile so it follows the student across devices. */
export interface UiState {
  /** When the spotlight tour was finished or skipped. */
  tourSeenAt?: string;
  /** One-stop feature spotlights already shown, e.g. "training". */
  spotlights?: string[];
}

export interface StudySession {
  id: string;
  subject: SubjectCode;
  topicId: string | null;
  intensity: Intensity;
  plannedMinutes: number;
  actualMinutes: number;
  startedAt: string;
  endedAt: string;
  date: ISODate;
  confidence: Rag | null;
  paperScore: number | null;
  markLossTags: MarkLossTag[];
  debriefCompleted: boolean;
  xpEarned: number;
  taskId: string | null;
  source: SessionSource;
  /** Session ran under Focus Lock right to the end (not unlocked early). */
  focusLock: boolean;
  /** Times the student left the app during Focus Lock (each break past the grace period). */
  distractionCount: number;
}

export interface TopicMastery {
  topicId: string;
  subject: SubjectCode;
  rag: Rag;
  errorCount: number;
  errorTags: Partial<Record<MarkLossTag, number>>;
  reviewCount: number;
  ease: number;
  intervalDays: number;
  lastReviewedAt: string | null;
  nextReviewOn: ISODate | null;
}

export interface CycleTest {
  id: string;
  name: string;
  testDate: ISODate;
  subjects: SubjectCode[];
  topicIds: string[];
  dailyMinutes: number;
  restDates: ISODate[];
  createdAt: string;
}

export interface CycleTestTask {
  id: string;
  cycleTestId: string;
  date: ISODate;
  subject: SubjectCode;
  topicId: string | null;
  kind: TaskKind;
  intensity: Intensity;
  minutes: number;
  title: string;
  order: number;
  completed: boolean;
  completedAt: string | null;
}

export interface ExamPaper {
  id: string;
  subject: SubjectCode;
  paperCode: string;
  paperName: string;
  date: ISODate;
  session: ExamSession;
  durationMinutes: number;
  kind: ExamKind;
  series: ExamSeries | null;
  notes: string | null;
}

export interface WellnessLog {
  id: string;
  date: ISODate;
  sleepHours: number | null;
  stress: number | null;
  hydrationGlasses: number;
  mood: Mood | null;
  recoveryBreaks: number;
  checkedInAt: string | null;
}

/** A running (or paused) focus timer. Persisted so refreshes never lose a workout. */
export interface ActiveSession {
  subject: SubjectCode;
  topicId: string | null;
  intensity: Intensity;
  plannedMinutes: number;
  taskId: string | null;
  title: string;
  startedAt: string;
  status: 'running' | 'paused';
  accumulatedMs: number;
  lastResumedAt: number | null;
  /** Focus Lock is engaged: fullscreen, leave detection and hold-to-unlock exit. */
  focusLock: boolean;
  distractionCount: number;
  /** Total time spent outside the app while locked. */
  awayMs: number;
  content?: SessionContent;
}

/** A finished timer waiting for its post-session debrief. */
export interface DebriefDraft {
  subject: SubjectCode;
  topicId: string | null;
  intensity: Intensity;
  plannedMinutes: number;
  actualMinutes: number;
  startedAt: string;
  endedAt: string;
  taskId: string | null;
  title: string;
  source: SessionSource;
  focusLock: boolean;
  distractionCount: number;
  content?: SessionContent;
}

export interface DebriefInput {
  confidence: Rag | null;
  paperScore: number | null;
  markLossTags: MarkLossTag[];
  completed: boolean;
  /** Mastery updates for the topics of a mixed question set (Warm-Up, Match Sim), from the marks. */
  topicReviews?: { topicId: string; rag: Rag }[];
}

export interface DebriefOutcome {
  xpEarned: number;
  /** XP_FOCUS_LOCK_BONUS when an unbroken Focus Lock session was logged, else 0. */
  focusBonusXp: number;
  newPr: { subject: SubjectCode; score: number; previous: number | null } | null;
  ringsJustClosed: boolean;
}

export interface StudyFitData {
  profile: Profile;
  sessions: StudySession[];
  mastery: Record<string, TopicMastery>;
  cycleTests: CycleTest[];
  tasks: CycleTestTask[];
  exams: ExamPaper[];
  wellness: Record<ISODate, WellnessLog>;
  /** Practice XP per day (question bank; later flashcards and quiz), already capped by the server. */
  bonusXp?: Record<ISODate, number>;
}

// ── Derived metrics ─────────────────────────────────────────────────────────

export interface WellnessBreakdown {
  sleep: number;
  stress: number;
  hydration: number;
  recovery: number;
  total: number;
}

export interface DayStats {
  date: ISODate;
  focusMinutes: number;
  focusGoal: number;
  focusPct: number;
  syllabusReps: number;
  syllabusGoal: number;
  syllabusPct: number;
  wellnessScore: number;
  wellnessPct: number;
  ringsClosed: number;
  allClosed: boolean;
  /** Focus Lock sessions completed without leaving the app (each earns the bonus). */
  unbrokenFocusLocks: number;
  rawXp: number;
  /** Practice XP included in xp (added after the balance multiplier, inside the anti-burnout cap). */
  bonusXp: number;
  xp: number;
  capped: boolean;
  multiplied: boolean;
  recoveryMode: boolean;
  sessions: number;
}

export interface TaperInfo {
  paper: ExamPaper;
  startsAt: Date;
  hoursLeft: number;
}

export interface QueueItem {
  id: string;
  source: 'cycle' | 'spaced' | 'taper' | 'suggested';
  subject: SubjectCode;
  topicId: string | null;
  intensity: Intensity;
  minutes: number;
  title: string;
  subtitle: string;
  taskId: string | null;
  completed: boolean;
  carriedOver: boolean;
  adapted: 'recovery' | 'taper' | null;
  optional: boolean;
}

// ── Squads ──────────────────────────────────────────────────────────────────

export interface Squad {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  createdAt: string;
}

export interface LeaderboardRow {
  userId: string;
  displayName: string;
  avatarColor: string;
  weeklyXp: number;
  ringClosurePct: number;
  streak: number;
  ringsClosedToday: number;
  isMe: boolean;
}

export type ActivityKind = 'rings_closed' | 'pr' | 'streak' | 'match_sim' | 'cycle_test_ready' | 'joined_squad';

export interface ActivityMeta {
  subject?: SubjectCode;
  score?: number;
  streak?: number;
  squadName?: string;
  testName?: string;
  minutes?: number;
  paper?: string;
}

export interface ActivityItem {
  id: string;
  userId: string;
  kind: ActivityKind;
  meta: ActivityMeta;
  createdAt: string;
  kudosCount: number;
  kudosByMe: boolean;
}

export interface PresenceInfo {
  userId: string;
  displayName: string;
  avatarColor: string;
  subject: SubjectCode;
  intensity: Intensity;
  title: string;
  startedAt: string;
  endsAt: string;
}

export interface MyStanding {
  userId: string;
  displayName: string;
  avatarColor: string;
  weeklyXp: number;
  ringClosurePct: number;
  streak: number;
  ringsClosedToday: number;
}
