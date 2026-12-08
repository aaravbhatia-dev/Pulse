'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useToast } from '@/components/ui/Toast';
import { primeAudio } from '@/hooks/useAmbientSound';
import { useNow } from '@/hooks/useNow';
import { BALANCE_MULTIPLIER, FOCUS_LOCK_GRACE_MS, STORAGE_KEYS, STREAK_MILESTONES, XP_FOCUS_LOCK_BONUS } from '../constants';
import {
  createCloudRepository,
  createDemoRepository,
  readCloudCache,
  readJSON,
  SyncRejectedError,
  writeJSON,
  type StudyFitRepository,
} from '../data/repository';
import { diffDays, isSeriesOpen, nextSeriesYear, toISODate, todayISO } from '../dates';
import { onAllRingsClosed, onCycleTestReminder, type NotificationRecipient } from '../emailNotifications';
import { enterFocusFullscreen, exitFocusFullscreen } from '../focusLock';
import { uuid } from '../id';
import {
  bestScore,
  buildStatsIndex,
  computeDayStats,
  computeStreak,
  heatmap,
  isRecoveryDay,
  isUnbrokenFocusLock,
  effectiveFocusGoal,
  sessionXp,
  personalRecords,
  upcomingCountdowns,
  weeklySummary,
  wellnessBreakdown,
  type CountdownTarget,
  type HeatCell,
  type PersonalRecord,
  type StatsIndex,
  type WeeklySummary,
} from '../metrics';
import { buildTrainingQueue, type TrainingQueue } from '../queue';
import { applyReview, generateCycleTestPlan, newMastery, rebalancePlan, setRating, type SchedulePlan } from '../scheduler';
import { blankProfile, emptyData, generateDemoData } from '../seed';
import { resetDemoSquads } from '../squads/demo';
import { getSquadService, resetSquadService, type ActivityRef } from '../squads/service';
import { getSupabaseBrowserClient } from '../supabase/client';
import { getTopic } from '../syllabus';
import { trackEvent } from '../track';
import type {
  ActiveSession,
  ActivityKind,
  ActivityMeta,
  CycleTest,
  CycleTestTask,
  DataMode,
  DayStats,
  DebriefDraft,
  SessionContent,
  DebriefInput,
  DebriefOutcome,
  ExamPaper,
  ExamSeries,
  Intensity,
  ISODate,
  Mood,
  MyStanding,
  Profile,
  StudyFitData,
  Rag,
  StudySession,
  SubjectCode,
  TaperInfo,
  UiState,
  WellnessBreakdown,
  WellnessLog,
} from '../types';
import { elapsedMs } from './session-math';

export type RecoveryRoutine = 'guided' | 'stretch' | 'eyes';

/** The "All 3 Rings Closed" celebration currently on screen. */
export interface Celebration {
  date: ISODate;
  /** Opened from Settings → Preview Celebration (does not mark the day as celebrated). */
  preview: boolean;
}
type Status = 'booting' | 'signed-out' | 'ready';

export interface OnboardingInput {
  displayName: string;
  avatarColor: string;
  subjects: SubjectCode[];
  examSeries: ExamSeries;
  examYear: number;
  dailyFocusGoal: number;
}

export interface StartSessionInput {
  subject: SubjectCode;
  topicId: string | null;
  intensity: Intensity;
  minutes: number;
  taskId?: string | null;
  title?: string;
  /** Engage Focus Lock (fullscreen, leave detection, hold-to-unlock). Defaults to off. */
  focusLock?: boolean;
  /** Content the session runs, e.g. a question set. */
  content?: SessionContent;
}

export interface ManualSessionInput {
  subject: SubjectCode;
  topicId: string | null;
  intensity: Intensity;
  minutes: number;
}

export interface CheckInInput {
  sleepHours: number;
  stress: number;
  hydrationGlasses: number;
  mood: Mood;
}

export interface CycleTestInput {
  name: string;
  testDate: ISODate;
  subjects: SubjectCode[];
  topicIds: string[];
  dailyMinutes: number;
  restDates: ISODate[];
}

export interface StudyFitActions {
  completeOnboarding(input: OnboardingInput): Promise<void>;
  updateProfile(patch: Partial<Profile>): void;
  startSession(input: StartSessionInput): void;
  pauseSession(): void;
  resumeSession(): void;
  resetSession(): void;
  cancelSession(): void;
  finishSession(): void;
  /** Counts one Focus Lock break (the student left the app for `awayMs`). */
  recordDistraction(awayMs: number): void;
  /** Releases Focus Lock early via hold-to-unlock. The unbroken bonus is forfeited. */
  unlockFocusLock(): void;
  logManualSession(input: ManualSessionInput): void;
  submitDebrief(input: DebriefInput): DebriefOutcome | null;
  checkIn(input: CheckInInput): void;
  adjustHydration(delta: number): void;
  logRecoveryBreak(): void;
  openRecovery(routine: RecoveryRoutine): void;
  closeRecovery(): void;
  createCycleTest(input: CycleTestInput): { test: CycleTest; plan: SchedulePlan };
  deleteCycleTest(id: string): void;
  rebalanceCycleTest(id: string): void;
  toggleTask(id: string): void;
  saveExam(exam: ExamPaper): void;
  deleteExam(id: string): void;
  rateTopic(topicId: string, rag: Rag): void;
  resetDemo(): void;
  signOut(): Promise<void>;
  enterDemoMode(): void;
  previewCelebration(): void;
  dismissCelebration(): void;
  /** Practice XP the server (or demo marking) awarded for a day. */
  addBonusXp(date: ISODate, xp: number): void;
  /** Continues the unfinished session saved on this device. Call from a tap (Focus Lock needs it). */
  resumePending(): void;
  /** Ends the saved session now and opens its debrief with the minutes already done. */
  finishPending(): void;
  /** Throws the saved session away. */
  discardPending(): void;
  /** Saves interface state (tour, spotlights) with the profile. */
  saveUiState(patch: Partial<UiState>): void;
}

interface StudyFitContextValue {
  status: Status;
  mode: DataMode;
  userId: string | null;
  email: string | null;
  data: StudyFitData | null;
  active: ActiveSession | null;
  /**
   * An unfinished session saved on this device (the app was closed or reloaded mid-session).
   * It never resumes by itself: the student taps Resume, Finish or Discard.
   */
  pendingResume: ActiveSession | null;
  debrief: DebriefDraft | null;
  recovery: RecoveryRoutine | null;
  celebration: Celebration | null;
  actions: StudyFitActions;
}

export interface StudyFitMetrics {
  now: Date;
  today: ISODate;
  index: StatsIndex;
  todayStats: DayStats;
  weekly: WeeklySummary;
  streak: number;
  heat: HeatCell[][];
  queue: TrainingQueue;
  taper: TaperInfo | null;
  records: Partial<Record<SubjectCode, PersonalRecord>>;
  countdowns: CountdownTarget[];
  wellnessToday: WellnessLog | undefined;
  breakdown: WellnessBreakdown;
  standing: MyStanding;
}

const StudyFitContext = createContext<StudyFitContextValue | null>(null);
const MetricsContext = createContext<StudyFitMetrics | null>(null);

const RINGS_POSTED_KEY = STORAGE_KEYS.ringsPostedOn;

/** Older persisted timers (before Focus Lock) restore with the lock off. */
function normaliseActive(session: ActiveSession | null): ActiveSession | null {
  if (!session) return null;
  return {
    ...session,
    focusLock: Boolean(session.focusLock),
    distractionCount: Math.max(0, session.distractionCount ?? 0),
    awayMs: Math.max(0, session.awayMs ?? 0),
  };
}

function normaliseDraft(draft: DebriefDraft | null): DebriefDraft | null {
  if (!draft) return null;
  return { ...draft, focusLock: Boolean(draft.focusLock), distractionCount: Math.max(0, draft.distractionCount ?? 0) };
}

/**
 * Saved on the device with the account it belongs to and when the app last saw it running,
 * so a reload never hands one account's session to another, and time while the app was
 * closed isn't counted as study.
 */
interface SavedSession {
  v: 2;
  ownerId: string;
  savedAt: number;
  session: ActiveSession;
}

interface SavedDraft {
  v: 2;
  ownerId: string;
  draft: DebriefDraft;
}

function isEnvelope(value: unknown): value is { v: 2; ownerId?: unknown } {
  return Boolean(value && typeof value === 'object' && (value as { v?: unknown }).v === 2);
}

/**
 * A running session restored from storage is paused at the moment the app last saw it.
 * Closing the app under Focus Lock is leaving StudyFit, so it counts as one break.
 */
function freezeSession(session: ActiveSession, seenAt: number): ActiveSession {
  if (session.status !== 'running' || session.lastResumedAt == null) return session;
  const now = Date.now();
  const seen = Math.min(seenAt, now);
  const ran = Math.max(0, seen - session.lastResumedAt);
  const away = now - seen;
  const broke = session.focusLock && away >= FOCUS_LOCK_GRACE_MS;
  return {
    ...session,
    status: 'paused',
    accumulatedMs: Math.min(session.accumulatedMs + ran, session.plannedMinutes * 60_000),
    lastResumedAt: null,
    distractionCount: session.distractionCount + (broke ? 1 : 0),
    awayMs: session.awayMs + (broke ? away : 0),
  };
}

function readSavedSession(ownerId: string): ActiveSession | null {
  const raw = readJSON<unknown>(STORAGE_KEYS.activeSession);
  if (!raw || typeof raw !== 'object') return null;
  if (isEnvelope(raw)) {
    const saved = raw as Partial<SavedSession>;
    if (saved.ownerId !== ownerId || !saved.session) return null;
    const session = normaliseActive(saved.session);
    return session ? freezeSession(session, typeof saved.savedAt === 'number' ? saved.savedAt : Date.now()) : null;
  }
  // Saved before StudyFit 1.4 (no owner or heartbeat): keep it, paused now.
  const legacy = normaliseActive(raw as ActiveSession);
  return legacy ? freezeSession(legacy, Date.now()) : null;
}

function readSavedDraft(ownerId: string): DebriefDraft | null {
  const raw = readJSON<unknown>(STORAGE_KEYS.debriefDraft);
  if (!raw || typeof raw !== 'object') return null;
  if (isEnvelope(raw)) {
    const saved = raw as Partial<SavedDraft>;
    return saved.ownerId === ownerId && saved.draft ? normaliseDraft(saved.draft) : null;
  }
  return normaliseDraft(raw as DebriefDraft);
}

function recipientOf(data: StudyFitData, email: string | null): NotificationRecipient {
  return { userId: data.profile.id, email, displayName: data.profile.displayName || 'Student' };
}

function readFlag(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeFlag(key: string, value: string | null) {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: flags simply don't persist.
  }
}

function sessionsOn(data: StudyFitData, date: ISODate): StudySession[] {
  return data.sessions.filter((session) => session.date === date);
}

function dayStatsFor(data: StudyFitData, date: ISODate): DayStats {
  return computeDayStats(date, sessionsOn(data, date), data.wellness[date], data.profile.dailyFocusGoal, data.bonusXp?.[date] ?? 0);
}

export function StudyFitProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [status, setStatus] = useState<Status>('booting');
  const [mode, setMode] = useState<DataMode>('demo');
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [data, setData] = useState<StudyFitData | null>(null);
  const [active, setActive] = useState<ActiveSession | null>(null);
  const [pendingResume, setPendingResume] = useState<ActiveSession | null>(null);
  const [debrief, setDebrief] = useState<DebriefDraft | null>(null);
  const [recovery, setRecovery] = useState<RecoveryRoutine | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);

  const repoRef = useRef<StudyFitRepository | null>(null);
  const dataRef = useRef<StudyFitData | null>(null);
  const activeRef = useRef<ActiveSession | null>(null);
  const pendingRef = useRef<ActiveSession | null>(null);
  const ownerRef = useRef<string | null>(null);
  const debriefRef = useRef<DebriefDraft | null>(null);
  const modeRef = useRef<DataMode>('demo');
  const emailRef = useRef<string | null>(null);
  const wellnessTimers = useRef<Map<ISODate, number>>(new Map());

  // ── Boot ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    // An unfinished session never takes over the screen on launch or sign-in: it waits as a
    // "Resume your session?" card until the student chooses.
    const restoreTimers = (ownerId: string) => {
      ownerRef.current = ownerId;
      const restoredPending = readSavedSession(ownerId);
      const restoredDebrief = readSavedDraft(ownerId);
      activeRef.current = null;
      pendingRef.current = restoredPending;
      debriefRef.current = restoredDebrief;
      setActive(null);
      setPendingResume(restoredPending);
      setDebrief(restoredDebrief);
    };

    const finishBoot = (loaded: StudyFitData, nextMode: DataMode, id: string, mail: string | null) => {
      dataRef.current = loaded;
      modeRef.current = nextMode;
      setData(loaded);
      setMode(nextMode);
      setUserId(id);
      setEmail(mail);
      emailRef.current = mail;
      restoreTimers(id);
      setStatus('ready');
      if (nextMode === 'cloud') trackEvent('app_open', { oncePerVisit: true });
    };

    const boot = async () => {
      const forcedDemo = readFlag(STORAGE_KEYS.mode) === 'demo';
      if (!supabase || forcedDemo) {
        const repo = createDemoRepository();
        repoRef.current = repo;
        const loaded = (await repo.load()) ?? emptyData(blankProfile(`demo-${uuid().slice(0, 8)}`));
        if (!cancelled) finishBoot(loaded, 'demo', loaded.profile.id, null);
        return;
      }

      modeRef.current = 'cloud';
      setMode('cloud');
      const { data: auth } = await supabase.auth.getSession();
      const session = auth.session;
      if (!session) {
        if (!cancelled) setStatus('signed-out');
        return;
      }
      const uid = session.user.id;
      const repo = createCloudRepository(supabase, uid);
      repoRef.current = repo;
      let loaded: StudyFitData | null = null;
      try {
        loaded = await repo.load();
      } catch (error) {
        loaded = readCloudCache(uid);
        const message = error instanceof Error ? error.message : 'Network error';
        if (!cancelled) {
          toast(loaded ? 'Offline: showing your last synced data.' : `Could not load your data. ${message}`, 'error');
        }
      }
      if (!cancelled) finishBoot(loaded ?? emptyData(blankProfile(uid)), 'cloud', uid, session.user.email ?? null);
    };

    boot();

    const subscription = supabase?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && modeRef.current === 'cloud') {
        dataRef.current = null;
        setData(null);
        setStatus('signed-out');
      }
    });

    return () => {
      cancelled = true;
      subscription?.data.subscription.unsubscribe();
    };
  }, [toast]);

  // ── Persistence ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!data) return;
    const id = window.setTimeout(() => repoRef.current?.persist(data), 350);
    return () => window.clearTimeout(id);
  }, [data]);

  // The running (or waiting) session is saved with its owner and a heartbeat, so a closed app
  // resumes from where it was last seen rather than counting the time it was shut.
  useEffect(() => {
    if (status !== 'ready') return;
    const save = () => {
      const session = activeRef.current ?? pendingRef.current;
      const ownerId = ownerRef.current;
      const envelope: SavedSession | null = session && ownerId ? { v: 2, ownerId, savedAt: Date.now(), session } : null;
      writeJSON(STORAGE_KEYS.activeSession, envelope);
    };
    save();
    if (active?.status !== 'running') return;
    const heartbeat = window.setInterval(save, 30_000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
    };
  }, [active, pendingResume, status]);

  useEffect(() => {
    if (status !== 'ready') return;
    const ownerId = ownerRef.current;
    writeJSON(STORAGE_KEYS.debriefDraft, debrief && ownerId ? ({ v: 2, ownerId, draft: debrief } satisfies SavedDraft) : null);
  }, [debrief, status]);

  // Theme follows the profile.
  const theme = data?.profile.theme ?? null;
  useEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    root.style.colorScheme = theme;
    writeFlag(STORAGE_KEYS.theme, theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#09090B' : '#F4F4F5');
  }, [theme]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  const commit = useCallback((updater: (previous: StudyFitData) => StudyFitData): StudyFitData | null => {
    const previous = dataRef.current;
    if (!previous) return null;
    const next = updater(previous);
    dataRef.current = next;
    setData(next);
    return next;
  }, []);

  const sync = useCallback(
    (task: Promise<void> | undefined, label: string) => {
      task?.catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        toast(`Couldn't sync ${label}. ${message}`, 'error');
      });
    },
    [toast],
  );

  /**
   * Shares a squad milestone once the data it depends on (`after`) is saved. The server
   * verifies every claim, so a post it can't prove is skipped quietly instead of nagging.
   */
  const post = useCallback(
    (kind: ActivityKind, meta: ActivityMeta, ref?: ActivityRef, after?: Promise<unknown>) => {
      const current = dataRef.current;
      if (!current) return;
      const service = getSquadService({
        mode: modeRef.current,
        userId: current.profile.id,
        supabase: getSupabaseBrowserClient(),
      });
      (after ?? Promise.resolve())
        .then(() => service.postActivity(kind, meta, ref))
        .catch((error: unknown) => {
          console.warn(`Squad post skipped (${kind}):`, error instanceof Error ? error.message : error);
        });
    },
    [],
  );

  /**
   * The moment the 3rd ring closes: posts to the squad feed, fires the email hook and
   * opens the celebration. Tracked per calendar date so refreshes never repeat it.
   */
  const detectRings = useCallback(
    (previous: StudyFitData, next: StudyFitData, date: ISODate, persisted?: () => Promise<unknown>) => {
      const before = dayStatsFor(previous, date).allClosed;
      const afterStats = dayStatsFor(next, date);
      if (!before && afterStats.allClosed && readFlag(RINGS_POSTED_KEY) !== date) {
        writeFlag(RINGS_POSTED_KEY, date);
        post('rings_closed', {}, { date }, persisted?.());
        const goal = next.profile.dailyFocusGoal;
        const index = buildStatsIndex(next.sessions, next.wellness, goal, next.bonusXp);
        const today = todayISO();
        onAllRingsClosed(
          {
            recipient: recipientOf(next, emailRef.current),
            date,
            focusMinutes: afterStats.focusMinutes,
            focusGoal: afterStats.focusGoal,
            syllabusReps: afterStats.syllabusReps,
            syllabusGoal: afterStats.syllabusGoal,
            wellnessScore: Math.round(afterStats.wellnessScore),
            xpToday: afterStats.xp,
            weeklyXp: weeklySummary(index, today).xp,
            streak: computeStreak(index, today),
            balanceMultiplier: BALANCE_MULTIPLIER,
          },
          modeRef.current,
        );
        if (date === todayISO()) setCelebration({ date, preview: false });
        else toast('All 3 rings closed. 1.5× Balance Multiplier unlocked.', 'xp');
        return true;
      }
      return false;
    },
    [post, toast],
  );

  const scheduleWellnessSync = useCallback(
    (date: ISODate) => {
      const timers = wellnessTimers.current;
      const existing = timers.get(date);
      if (existing) window.clearTimeout(existing);
      timers.set(
        date,
        window.setTimeout(() => {
          timers.delete(date);
          const log = dataRef.current?.wellness[date];
          if (log) sync(repoRef.current?.upsertWellness(log), 'wellness');
        }, 600),
      );
    },
    [sync],
  );

  /** Saves a pending (debounced) wellness edit right away and returns that save. */
  const flushWellnessSync = useCallback(
    (date: ISODate): Promise<void> => {
      const timers = wellnessTimers.current;
      const pending = timers.get(date);
      if (pending == null) return Promise.resolve();
      window.clearTimeout(pending);
      timers.delete(date);
      const log = dataRef.current?.wellness[date];
      const task = log ? repoRef.current?.upsertWellness(log) : undefined;
      if (!task) return Promise.resolve();
      sync(task, 'wellness');
      return task;
    },
    [sync],
  );

  const upsertWellnessLocal = useCallback(
    (date: ISODate, patch: (log: WellnessLog) => WellnessLog) => {
      let previous = null as StudyFitData | null;
      const next = commit((current) => {
        previous = current;
        const base: WellnessLog = current.wellness[date] ?? {
          id: uuid(),
          date,
          sleepHours: null,
          stress: null,
          hydrationGlasses: 0,
          mood: null,
          recoveryBreaks: 0,
          checkedInAt: null,
        };
        return { ...current, wellness: { ...current.wellness, [date]: patch(base) } };
      });
      scheduleWellnessSync(date);
      // If this edit closes the last ring, save it now so the server can verify the feed post.
      if (previous && next) detectRings(previous, next, date, () => flushWellnessSync(date));
      return next;
    },
    [commit, detectRings, flushWellnessSync, scheduleWellnessSync],
  );

  const markCycleDoneIfComplete = useCallback(
    (previous: StudyFitData, next: StudyFitData, cycleTestId: string, persisted?: Promise<unknown>) => {
      const wasDone = previous.tasks.filter((t) => t.cycleTestId === cycleTestId).every((t) => t.completed);
      const tasks = next.tasks.filter((t) => t.cycleTestId === cycleTestId);
      if (!wasDone && tasks.length > 0 && tasks.every((t) => t.completed)) {
        const test = next.cycleTests.find((t) => t.id === cycleTestId);
        post('cycle_test_ready', { testName: test ? test.name.split(':')[0].trim() : 'Cycle Test' }, { id: cycleTestId }, persisted);
        toast('Plan complete. Every task done before test day.', 'success');
      }
    },
    [post, toast],
  );

  // ── Actions ───────────────────────────────────────────────────────────────
  const completeOnboarding = useCallback(
    async (input: OnboardingInput) => {
      const current = dataRef.current;
      if (!current) return;
      const profile: Profile = {
        ...current.profile,
        displayName: input.displayName.trim().slice(0, 40) || 'Student',
        avatarColor: input.avatarColor,
        subjects: input.subjects,
        examSeries: input.examSeries,
        examYear: isSeriesOpen(input.examSeries, input.examYear) ? input.examYear : nextSeriesYear(input.examSeries, todayISO()),
        dailyFocusGoal: input.dailyFocusGoal,
        onboarded: true,
      };
      if (modeRef.current === 'demo') {
        resetSquadService();
        resetDemoSquads();
        commit(() => ({ profile, ...generateDemoData(profile) }));
        toast(`Welcome, ${profile.displayName.split(' ')[0]}. Your training block is ready.`, 'success');
        return;
      }
      commit((previous) => ({ ...previous, profile }));
      try {
        await repoRef.current?.saveProfile(profile);
        toast(`Welcome, ${profile.displayName.split(' ')[0]}. Let's build your first plan.`, 'success');
      } catch (error) {
        toast(`Couldn't save your profile. ${error instanceof Error ? error.message : ''}`, 'error');
      }
    },
    [commit, toast],
  );

  const updateProfile = useCallback(
    (patch: Partial<Profile>) => {
      const next = commit((current) => ({ ...current, profile: { ...current.profile, ...patch } }));
      if (next) sync(repoRef.current?.saveProfile(next.profile), 'profile');
    },
    [commit, sync],
  );

  const setActiveSession = useCallback((session: ActiveSession | null) => {
    activeRef.current = session;
    setActive(session);
  }, []);

  const setDebriefDraft = useCallback((draft: DebriefDraft | null) => {
    debriefRef.current = draft;
    setDebrief(draft);
  }, []);

  const setPending = useCallback((session: ActiveSession | null) => {
    pendingRef.current = session;
    setPendingResume(session);
  }, []);

  const startSession = useCallback(
    (input: StartSessionInput) => {
      primeAudio(); // runs inside the click handler, so iOS unlocks audio for the completion chime
      setPending(null); // a new session replaces one that was waiting to be resumed
      const focusLock = Boolean(input.focusLock);
      if (focusLock) enterFocusFullscreen(); // also needs the click's user activation
      const topic = getTopic(input.topicId);
      setActiveSession({
        subject: input.subject,
        topicId: input.topicId,
        intensity: input.intensity,
        plannedMinutes: Math.max(1, Math.round(input.minutes)),
        taskId: input.taskId ?? null,
        title: input.title ?? (topic ? `${topic.number} ${topic.title}` : 'Mixed topics'),
        startedAt: new Date().toISOString(),
        status: 'running',
        accumulatedMs: 0,
        lastResumedAt: Date.now(),
        focusLock,
        distractionCount: 0,
        awayMs: 0,
        content: input.content,
      });
    },
    [setActiveSession, setPending],
  );

  const pauseSession = useCallback(() => {
    const current = activeRef.current;
    if (!current || current.status !== 'running') return;
    setActiveSession({ ...current, status: 'paused', accumulatedMs: elapsedMs(current), lastResumedAt: null });
  }, [setActiveSession]);

  const resumeSession = useCallback(() => {
    const current = activeRef.current;
    if (!current || current.status === 'running') return;
    setActiveSession({ ...current, status: 'running', lastResumedAt: Date.now() });
  }, [setActiveSession]);

  const resetSession = useCallback(() => {
    const current = activeRef.current;
    if (!current) return;
    setActiveSession({ ...current, status: 'paused', accumulatedMs: 0, lastResumedAt: null });
  }, [setActiveSession]);

  const cancelSession = useCallback(() => {
    exitFocusFullscreen();
    setActiveSession(null);
  }, [setActiveSession]);

  const recordDistraction = useCallback(
    (awayMs: number) => {
      const current = activeRef.current;
      if (!current || !current.focusLock) return;
      setActiveSession({
        ...current,
        distractionCount: current.distractionCount + 1,
        awayMs: current.awayMs + Math.max(0, Math.round(awayMs)),
      });
    },
    [setActiveSession],
  );

  const unlockFocusLock = useCallback(() => {
    const current = activeRef.current;
    if (!current || !current.focusLock) return;
    exitFocusFullscreen();
    setActiveSession({ ...current, focusLock: false });
    toast('Focus Lock released. This session no longer earns the unbroken bonus.', 'default');
  }, [setActiveSession, toast]);

  const finishSession = useCallback(() => {
    const current = activeRef.current;
    if (!current) return;
    const elapsed = Math.min(elapsedMs(current), current.plannedMinutes * 60_000);
    const actualMinutes = Math.round(elapsed / 60_000);
    exitFocusFullscreen();
    setActiveSession(null);
    if (actualMinutes < 1) {
      toast('Session under a minute, so nothing was logged.', 'default');
      return;
    }
    setDebriefDraft({
      subject: current.subject,
      topicId: current.topicId,
      intensity: current.intensity,
      plannedMinutes: current.plannedMinutes,
      actualMinutes,
      startedAt: current.startedAt,
      endedAt: new Date().toISOString(),
      taskId: current.taskId,
      title: current.title,
      source: 'timer',
      // The bonus needs the lock held to the planned end (for a question set, to its last answer);
      // finishing early via unlock already cleared it.
      focusLock: current.content
        ? current.focusLock && current.distractionCount === 0
        : current.focusLock && elapsed >= current.plannedMinutes * 60_000 - 1000,
      distractionCount: current.distractionCount,
      content: current.content,
    });
  }, [setActiveSession, setDebriefDraft, toast]);

  const resumePending = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    primeAudio();
    if (pending.focusLock) enterFocusFullscreen(); // the Resume tap is the user activation fullscreen needs
    setPending(null);
    setActiveSession({ ...pending, status: 'running', lastResumedAt: Date.now() });
  }, [setActiveSession, setPending]);

  const finishPending = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    setPending(null);
    // Finishing early forfeits the unbroken-lock bonus, as it would mid-session.
    activeRef.current = { ...pending, focusLock: false };
    finishSession();
  }, [finishSession, setPending]);

  const discardPending = useCallback(() => setPending(null), [setPending]);

  const logManualSession = useCallback(
    (input: ManualSessionInput) => {
      const end = new Date();
      const topic = getTopic(input.topicId);
      setDebriefDraft({
        subject: input.subject,
        topicId: input.topicId,
        intensity: input.intensity,
        plannedMinutes: input.minutes,
        actualMinutes: input.minutes,
        startedAt: new Date(end.getTime() - input.minutes * 60_000).toISOString(),
        endedAt: end.toISOString(),
        taskId: null,
        title: topic ? `${topic.number} ${topic.title}` : 'Mixed topics',
        source: 'manual',
        focusLock: false,
        distractionCount: 0,
      });
    },
    [setDebriefDraft],
  );

  /**
   * Saves a session through the server, which has the final say on minutes, XP and date.
   * Adopts the stored version, or removes the session again if the server rejected it.
   */
  const saveSession = useCallback(
    (session: StudySession): Promise<StudySession> => {
      const repo = repoRef.current;
      if (!repo) return Promise.resolve(session);
      const saved = repo.insertSession(session);
      saved.then(
        (stored) => {
          const same =
            stored.actualMinutes === session.actualMinutes &&
            stored.xpEarned === session.xpEarned &&
            stored.date === session.date &&
            stored.focusLock === session.focusLock &&
            stored.debriefCompleted === session.debriefCompleted;
          if (modeRef.current === 'cloud') trackEvent('session_saved');
          if (same) return;
          commit((current) => ({
            ...current,
            sessions: current.sessions.map((s) => (s.id === stored.id ? stored : s)),
          }));
          if (stored.actualMinutes < session.actualMinutes) {
            const reason =
              session.source === 'manual' && session.actualMinutes > 180 && stored.actualMinutes === 180
                ? 'Manual logs count up to 3 hours'
                : "That's what fits in today's 12-hour limit";
            toast(`Saved as ${stored.actualMinutes} min. ${reason}.`, 'default');
          }
        },
        (error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          if (error instanceof SyncRejectedError) {
            commit((current) => ({ ...current, sessions: current.sessions.filter((s) => s.id !== session.id) }));
            toast(`Session not saved. ${message}.`, 'error');
          } else {
            toast(`Couldn't sync session. ${message}`, 'error');
          }
        },
      );
      return saved;
    },
    [commit, toast],
  );

  const submitDebrief = useCallback(
    (input: DebriefInput): DebriefOutcome | null => {
      const draft = debriefRef.current;
      const previous = dataRef.current;
      if (!draft || !previous) return null;

      const nowIso = new Date().toISOString();
      const date = toISODate(new Date(draft.endedAt));
      const completed = input.completed;
      const session: StudySession = {
        id: uuid(),
        subject: draft.subject,
        topicId: draft.topicId,
        intensity: draft.intensity,
        plannedMinutes: draft.plannedMinutes,
        actualMinutes: draft.actualMinutes,
        startedAt: draft.startedAt,
        endedAt: draft.endedAt,
        date,
        confidence: completed ? input.confidence : null,
        paperScore: completed && input.paperScore != null ? Math.min(100, Math.max(0, input.paperScore)) : null,
        markLossTags: completed ? input.markLossTags : [],
        debriefCompleted: completed,
        xpEarned: 0,
        taskId: draft.taskId,
        source: draft.source,
        focusLock: draft.focusLock,
        distractionCount: draft.distractionCount,
      };
      session.xpEarned = sessionXp(session);
      const xpEarned = session.xpEarned;
      const focusBonusXp = isUnbrokenFocusLock(session) ? XP_FOCUS_LOCK_BONUS : 0;

      const previousBest = bestScore(previous.sessions, draft.subject);
      const masteryRows: StudyFitData['mastery'][string][] = [];
      if (completed && draft.topicId && input.confidence) {
        const base = previous.mastery[draft.topicId] ?? newMastery(draft.topicId, draft.subject);
        masteryRows.push(applyReview(base, input.confidence, input.markLossTags, date, nowIso));
      }
      // A mixed question set (Warm-Up, Match Sim) reviews each topic it tested well enough, from the marks.
      if (completed) {
        for (const review of input.topicReviews ?? []) {
          const topic = getTopic(review.topicId);
          if (!topic || topic.subject !== draft.subject || review.topicId === draft.topicId) continue;
          const base = previous.mastery[review.topicId] ?? newMastery(review.topicId, draft.subject);
          masteryRows.push(applyReview(base, review.rag, [], date, nowIso));
        }
      }
      let taskRow: CycleTestTask | null = null;
      if (draft.taskId) {
        const task = previous.tasks.find((t) => t.id === draft.taskId);
        if (task && !task.completed) taskRow = { ...task, completed: true, completedAt: nowIso };
      }

      const next = commit((current) => ({
        ...current,
        sessions: [...current.sessions, session],
        mastery: masteryRows.length > 0 ? { ...current.mastery, ...Object.fromEntries(masteryRows.map((row) => [row.topicId, row])) } : current.mastery,
        tasks: taskRow ? current.tasks.map((t) => (t.id === taskRow!.id ? taskRow! : t)) : current.tasks,
      }));
      setDebriefDraft(null);
      if (!next) return null;

      const repo = repoRef.current;
      const saved = saveSession(session);
      if (masteryRows.length > 0) sync(repo?.upsertMastery(masteryRows), 'topic mastery');
      const taskSaved = taskRow ? repo?.updateTask(taskRow) : undefined;
      if (taskSaved) sync(taskSaved, 'plan task');

      // Milestones → squad feed.
      const score = session.paperScore;
      const newPr =
        score != null && (previousBest == null || score > previousBest)
          ? { subject: draft.subject, score, previous: previousBest }
          : null;
      if (newPr && newPr.previous != null) post('pr', { subject: draft.subject, score: newPr.score }, { id: session.id }, saved);
      if (draft.intensity === 'match' && draft.actualMinutes >= 60) {
        post('match_sim', { subject: draft.subject, minutes: draft.actualMinutes }, { id: session.id }, saved);
      }
      const ringsJustClosed = detectRings(previous, next, date, () => Promise.all([saved, flushWellnessSync(date)]));
      const today = todayISO();
      const goal = next.profile.dailyFocusGoal;
      const streakBefore = computeStreak(buildStatsIndex(previous.sessions, previous.wellness, goal), today);
      const streakAfter = computeStreak(buildStatsIndex(next.sessions, next.wellness, goal), today);
      if (streakAfter > streakBefore && STREAK_MILESTONES.includes(streakAfter)) {
        post('streak', { streak: streakAfter }, undefined, saved);
        toast(`${streakAfter}-day streak. Consistency compounds.`, 'xp');
      }
      if (taskRow) markCycleDoneIfComplete(previous, next, taskRow.cycleTestId, Promise.all([saved, taskSaved]));

      return { xpEarned, focusBonusXp, newPr, ringsJustClosed };
    },
    [commit, detectRings, flushWellnessSync, markCycleDoneIfComplete, post, saveSession, setDebriefDraft, sync, toast],
  );

  const checkIn = useCallback(
    (input: CheckInInput) => {
      const date = todayISO();
      const before = dataRef.current?.wellness[date];
      const wasRecovery = isRecoveryDay(before);
      const next = upsertWellnessLocal(date, (log) => ({
        ...log,
        sleepHours: Math.round(input.sleepHours * 2) / 2,
        stress: input.stress,
        hydrationGlasses: input.hydrationGlasses,
        mood: input.mood,
        checkedInAt: new Date().toISOString(),
      }));
      if (!next) return;
      if (modeRef.current === 'cloud') trackEvent('checkin');
      const log = next.wellness[date];
      if (isRecoveryDay(log) && !wasRecovery) {
        const goal = effectiveFocusGoal(next.profile.dailyFocusGoal, log);
        toast(`Recovery mode on: today's Focus target is ${goal} min. Warm-Ups first.`, 'default');
      } else {
        toast('Checked in. Thanks for looking after yourself.', 'success');
      }
    },
    [toast, upsertWellnessLocal],
  );

  const adjustHydration = useCallback(
    (delta: number) => {
      upsertWellnessLocal(todayISO(), (log) => ({
        ...log,
        hydrationGlasses: Math.min(20, Math.max(0, log.hydrationGlasses + delta)),
      }));
    },
    [upsertWellnessLocal],
  );

  const logRecoveryBreak = useCallback(() => {
    upsertWellnessLocal(todayISO(), (log) => ({ ...log, recoveryBreaks: Math.min(50, log.recoveryBreaks + 1) }));
    toast('Recovery break logged. Your Wellness ring thanks you.', 'success');
  }, [toast, upsertWellnessLocal]);

  const openRecovery = useCallback((routine: RecoveryRoutine) => setRecovery(routine), []);
  const closeRecovery = useCallback(() => setRecovery(null), []);

  const createCycleTest = useCallback(
    (input: CycleTestInput) => {
      const current = dataRef.current!;
      const plan = generateCycleTestPlan({
        testDate: input.testDate,
        topicIds: input.topicIds,
        dailyMinutes: input.dailyMinutes,
        restDates: input.restDates,
        startDate: todayISO(),
        mastery: current.mastery,
      });
      const test: CycleTest = {
        id: uuid(),
        name: input.name.trim() || 'Cycle Test',
        testDate: input.testDate,
        subjects: input.subjects,
        topicIds: input.topicIds,
        dailyMinutes: input.dailyMinutes,
        restDates: input.restDates,
        createdAt: new Date().toISOString(),
      };
      const tasks: CycleTestTask[] = plan.tasks.map((task) => ({
        id: uuid(),
        cycleTestId: test.id,
        ...task,
        completed: false,
        completedAt: null,
      }));
      commit((previous) => ({
        ...previous,
        cycleTests: [...previous.cycleTests, test].sort((a, b) => a.testDate.localeCompare(b.testDate)),
        tasks: [...previous.tasks, ...tasks],
      }));
      sync(repoRef.current?.insertCycleTest(test, tasks), 'cycle test');
      toast(`Plan ready: ${tasks.length} sessions across ${plan.studyDays.length} days.`, 'success');
      return { test, plan };
    },
    [commit, sync, toast],
  );

  const deleteCycleTest = useCallback(
    (id: string) => {
      commit((previous) => ({
        ...previous,
        cycleTests: previous.cycleTests.filter((t) => t.id !== id),
        tasks: previous.tasks.filter((t) => t.cycleTestId !== id),
      }));
      sync(repoRef.current?.deleteCycleTest(id), 'cycle test');
    },
    [commit, sync],
  );

  const rebalanceCycleTest = useCallback(
    (id: string) => {
      const current = dataRef.current;
      const test = current?.cycleTests.find((t) => t.id === id);
      if (!current || !test) return;
      const existing = current.tasks.filter((t) => t.cycleTestId === id);
      const { removeIds, plan } = rebalancePlan(
        {
          testDate: test.testDate,
          topicIds: test.topicIds,
          dailyMinutes: test.dailyMinutes,
          restDates: test.restDates,
          mastery: current.mastery,
        },
        existing,
        todayISO(),
      );
      const added: CycleTestTask[] = plan.tasks.map((task) => ({
        id: uuid(),
        cycleTestId: id,
        ...task,
        completed: false,
        completedAt: null,
      }));
      const removeSet = new Set(removeIds);
      commit((previous) => ({
        ...previous,
        tasks: [...previous.tasks.filter((t) => !removeSet.has(t.id)), ...added],
      }));
      sync(repoRef.current?.replaceTasks(removeIds, added), 'plan');
      toast(`Rebalanced: ${added.length} sessions re-spaced from today using your latest ratings.`, 'success');
    },
    [commit, sync, toast],
  );

  const toggleTask = useCallback(
    (id: string) => {
      let changed = null as CycleTestTask | null;
      let previousData = null as StudyFitData | null;
      const next = commit((previous) => {
        previousData = previous;
        return {
          ...previous,
          tasks: previous.tasks.map((task) => {
            if (task.id !== id) return task;
            changed = {
              ...task,
              completed: !task.completed,
              completedAt: task.completed ? null : new Date().toISOString(),
            };
            return changed;
          }),
        };
      });
      const updated = changed;
      if (updated) {
        const saved = repoRef.current?.updateTask(updated);
        sync(saved, 'plan task');
        if (updated.completed && previousData && next) markCycleDoneIfComplete(previousData, next, updated.cycleTestId, saved);
      }
    },
    [commit, markCycleDoneIfComplete, sync],
  );

  const saveExam = useCallback(
    (exam: ExamPaper) => {
      commit((previous) => {
        const exists = previous.exams.some((e) => e.id === exam.id);
        const exams = exists ? previous.exams.map((e) => (e.id === exam.id ? exam : e)) : [...previous.exams, exam];
        exams.sort((a, b) => a.date.localeCompare(b.date) || a.session.localeCompare(b.session));
        return { ...previous, exams };
      });
      sync(repoRef.current?.upsertExam(exam), 'exam');
    },
    [commit, sync],
  );

  const deleteExam = useCallback(
    (id: string) => {
      commit((previous) => ({ ...previous, exams: previous.exams.filter((e) => e.id !== id) }));
      sync(repoRef.current?.deleteExam(id), 'exam');
    },
    [commit, sync],
  );

  const rateTopic = useCallback(
    (topicId: string, rag: Rag) => {
      const topic = getTopic(topicId);
      if (!topic) return;
      const today = todayISO();
      let row = null as StudyFitData['mastery'][string] | null;
      commit((previous) => {
        const base = previous.mastery[topicId] ?? newMastery(topicId, topic.subject, rag);
        row = setRating(base, rag, today);
        return { ...previous, mastery: { ...previous.mastery, [topicId]: row } };
      });
      if (row) sync(repoRef.current?.upsertMastery([row]), 'topic rating');
    },
    [commit, sync],
  );

  const saveUiState = useCallback(
    (patch: Partial<UiState>) => {
      const next = commit((current) => ({ ...current, profile: { ...current.profile, uiState: { ...current.profile.uiState, ...patch } } }));
      const state = next?.profile.uiState;
      // Best effort and quiet: the device remembers it either way.
      if (state) repoRef.current?.saveUiState(state).catch(() => undefined);
    },
    [commit],
  );

  const resetDemo = useCallback(() => {
    writeJSON(STORAGE_KEYS.demoData, null);
    writeJSON(STORAGE_KEYS.activeSession, null);
    writeJSON(STORAGE_KEYS.debriefDraft, null);
    writeFlag(RINGS_POSTED_KEY, null);
    resetDemoSquads();
    resetSquadService();
    window.location.assign('/today');
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    writeJSON(STORAGE_KEYS.activeSession, null);
    writeJSON(STORAGE_KEYS.debriefDraft, null);
    resetSquadService();
    if (modeRef.current === 'demo') {
      writeFlag(STORAGE_KEYS.mode, null);
      window.location.assign(supabase ? '/login' : '/today');
      return;
    }
    await supabase?.auth.signOut();
    window.location.assign('/login');
  }, []);

  const enterDemoMode = useCallback(() => {
    writeFlag(STORAGE_KEYS.mode, 'demo');
    resetSquadService();
    window.location.assign('/today');
  }, []);

  const previewCelebration = useCallback(() => setCelebration({ date: todayISO(), preview: true }), []);
  const dismissCelebration = useCallback(() => setCelebration(null), []);

  const addBonusXp = useCallback(
    (date: ISODate, xp: number) => {
      if (!(xp > 0)) return;
      commit((previous) => ({
        ...previous,
        bonusXp: { ...(previous.bonusXp ?? {}), [date]: (previous.bonusXp?.[date] ?? 0) + Math.round(xp) },
      }));
    },
    [commit],
  );

  // Cycle Test reminder hook: once per test per day while the test is 1–2 days away.
  useEffect(() => {
    if (status !== 'ready' || !data) return;
    const today = todayISO();
    const sent = readJSON<Record<string, ISODate>>(STORAGE_KEYS.cycleReminders) ?? {};
    let changed = false;
    for (const test of data.cycleTests) {
      const daysLeft = diffDays(test.testDate, today);
      if (daysLeft < 1 || daysLeft > 2 || sent[test.id] === today) continue;
      const remaining = data.tasks.filter((t) => t.cycleTestId === test.id && !t.completed);
      onCycleTestReminder(
        {
          recipient: recipientOf(data, emailRef.current),
          test: { id: test.id, name: test.name, testDate: test.testDate, topicCount: test.topicIds.length },
          daysLeft,
          tasksRemaining: remaining.length,
          minutesRemaining: remaining.reduce((sum, t) => sum + t.minutes, 0),
        },
        modeRef.current,
      );
      sent[test.id] = today;
      changed = true;
    }
    if (changed) {
      const live = new Set(data.cycleTests.map((t) => t.id));
      writeJSON(STORAGE_KEYS.cycleReminders, Object.fromEntries(Object.entries(sent).filter(([id]) => live.has(id))));
    }
  }, [data, status]);

  const actions = useMemo<StudyFitActions>(
    () => ({
      completeOnboarding,
      updateProfile,
      startSession,
      pauseSession,
      resumeSession,
      resetSession,
      cancelSession,
      finishSession,
      recordDistraction,
      unlockFocusLock,
      logManualSession,
      submitDebrief,
      checkIn,
      adjustHydration,
      logRecoveryBreak,
      openRecovery,
      closeRecovery,
      createCycleTest,
      deleteCycleTest,
      rebalanceCycleTest,
      toggleTask,
      saveExam,
      deleteExam,
      rateTopic,
      resetDemo,
      signOut,
      enterDemoMode,
      previewCelebration,
      dismissCelebration,
      addBonusXp,
      resumePending,
      finishPending,
      discardPending,
      saveUiState,
    }),
    [
      completeOnboarding,
      updateProfile,
      startSession,
      pauseSession,
      resumeSession,
      resetSession,
      cancelSession,
      finishSession,
      recordDistraction,
      unlockFocusLock,
      logManualSession,
      submitDebrief,
      checkIn,
      adjustHydration,
      logRecoveryBreak,
      openRecovery,
      closeRecovery,
      createCycleTest,
      deleteCycleTest,
      rebalanceCycleTest,
      toggleTask,
      saveExam,
      deleteExam,
      rateTopic,
      resetDemo,
      signOut,
      enterDemoMode,
      previewCelebration,
      dismissCelebration,
      addBonusXp,
      resumePending,
      finishPending,
      discardPending,
      saveUiState,
    ],
  );

  const value = useMemo<StudyFitContextValue>(
    () => ({ status, mode, userId, email, data, active, pendingResume, debrief, recovery, celebration, actions }),
    [status, mode, userId, email, data, active, pendingResume, debrief, recovery, celebration, actions],
  );

  return (
    <StudyFitContext.Provider value={value}>
      <MetricsProvider data={data}>{children}</MetricsProvider>
    </StudyFitContext.Provider>
  );
}

function computeMetrics(data: StudyFitData, now: Date): StudyFitMetrics {
  const today = toISODate(now);
  const { profile } = data;
  const index = buildStatsIndex(data.sessions, data.wellness, profile.dailyFocusGoal, data.bonusXp);
  const todayStats = index.get(today);
  const weekly = weeklySummary(index, today);
  const streak = computeStreak(index, today);
  const queue = buildTrainingQueue({
    today,
    now,
    profile,
    tasks: data.tasks,
    cycleTests: data.cycleTests,
    mastery: data.mastery,
    sessions: data.sessions,
    wellnessLog: data.wellness[today],
    exams: data.exams,
  });
  const wellnessToday = data.wellness[today];
  return {
    now,
    today,
    index,
    todayStats,
    weekly,
    streak,
    heat: heatmap(index, today, 12),
    queue,
    taper: queue.taper,
    records: personalRecords(data.sessions),
    countdowns: upcomingCountdowns(data.cycleTests, data.exams, data.mastery, now),
    wellnessToday,
    breakdown: wellnessBreakdown(wellnessToday),
    standing: {
      userId: profile.id,
      displayName: profile.displayName || 'You',
      avatarColor: profile.avatarColor,
      weeklyXp: weekly.xp,
      ringClosurePct: weekly.ringClosurePct,
      streak,
      ringsClosedToday: todayStats.ringsClosed,
    },
  };
}

function MetricsProvider({ data, children }: { data: StudyFitData | null; children: ReactNode }) {
  const now = useNow(30_000);
  const metrics = useMemo(() => (data ? computeMetrics(data, now) : null), [data, now]);
  return <MetricsContext.Provider value={metrics}>{children}</MetricsContext.Provider>;
}

export function useStudyFit(): StudyFitContextValue {
  const context = useContext(StudyFitContext);
  if (!context) throw new Error('useStudyFit must be used inside <StudyFitProvider>');
  return context;
}

/** Data + metrics for screens rendered after boot (AppShell guarantees both exist). */
export function useStudyFitData(): { data: StudyFitData; metrics: StudyFitMetrics; actions: StudyFitActions } {
  const context = useStudyFit();
  const metrics = useContext(MetricsContext);
  if (!context.data || !metrics) throw new Error('useStudyFitData used before StudyFit finished booting');
  return { data: context.data, metrics, actions: context.actions };
}

export function useMetrics(): StudyFitMetrics | null {
  return useContext(MetricsContext);
}
