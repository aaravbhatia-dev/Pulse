import { clamp } from './cn';
import {
  ANTI_BURNOUT_CAP,
  BALANCE_MULTIPLIER,
  HYDRATION_GOAL,
  RECOVERY_REDUCTION,
  RECOVERY_SLEEP_THRESHOLD,
  RECOVERY_STRESS_THRESHOLD,
  TAPER_WINDOW_HOURS,
  WELLNESS_GOAL_POINTS,
  XP_FOCUS_LOCK_BONUS,
  XP_PER_DEBRIEF,
  XP_PER_MINUTE,
} from './constants';
import { addDays, dayStart, diffDays, examStart, startOfWeek } from './dates';
import { subjectTopics } from './syllabus';
import type {
  CycleTest,
  DayStats,
  ExamPaper,
  ISODate,
  StudySession,
  SubjectCode,
  TaperInfo,
  TopicMastery,
  WellnessBreakdown,
  WellnessLog,
} from './types';

// ── Wellness ────────────────────────────────────────────────────────────────

function stressPoints(stress: number | null | undefined): number {
  switch (stress) {
    case 1:
    case 2:
      return 20;
    case 3:
      return 13;
    case 4:
      return 6;
    default:
      return 0;
  }
}

/** Mirrors public.wellness_score(): sleep 50 · stress 20 · hydration 15 · recovery 15. */
export function wellnessBreakdown(log: WellnessLog | null | undefined): WellnessBreakdown {
  const sleep = log?.sleepHours == null ? 0 : clamp((log.sleepHours - 4) / 4, 0, 1) * 50;
  const stress = stressPoints(log?.stress);
  const hydration = Math.min(1, (log?.hydrationGlasses ?? 0) / HYDRATION_GOAL) * 15;
  const recovery = Math.min(1, (log?.recoveryBreaks ?? 0) / 2) * 15;
  const total = Math.round((sleep + stress + hydration + recovery) * 10) / 10;
  return { sleep, stress, hydration, recovery, total };
}

export function isRecoveryDay(log: WellnessLog | null | undefined): boolean {
  if (!log) return false;
  return (
    (log.sleepHours != null && log.sleepHours < RECOVERY_SLEEP_THRESHOLD) ||
    (log.stress != null && log.stress >= RECOVERY_STRESS_THRESHOLD)
  );
}

export function effectiveFocusGoal(goal: number, log: WellnessLog | null | undefined): number {
  if (!isRecoveryDay(log)) return goal;
  return Math.max(15, Math.round((goal * (1 - RECOVERY_REDUCTION)) / 5) * 5);
}

export function syllabusGoal(goal: number): number {
  return clamp(Math.round(goal / 30), 2, 4);
}

// ── Daily stats, XP and the anti-burnout cap ────────────────────────────────

/** A Focus Lock session that ran to the end without the student leaving the app. */
export function isUnbrokenFocusLock(session: Pick<StudySession, 'focusLock' | 'distractionCount'>): boolean {
  return Boolean(session.focusLock) && (session.distractionCount ?? 0) === 0;
}

/** XP stored on a session: minutes + debrief bonus + unbroken Focus Lock bonus. */
export function sessionXp(session: Pick<StudySession, 'actualMinutes' | 'debriefCompleted' | 'focusLock' | 'distractionCount'>): number {
  return (
    session.actualMinutes * XP_PER_MINUTE +
    (session.debriefCompleted ? XP_PER_DEBRIEF : 0) +
    (isUnbrokenFocusLock(session) ? XP_FOCUS_LOCK_BONUS : 0)
  );
}

export function computeDayStats(
  date: ISODate,
  daySessions: StudySession[],
  log: WellnessLog | null | undefined,
  dailyGoal: number,
  /** Practice XP earned that day (server-capped). Mirrors get_squad_leaderboard. */
  bonusXp = 0,
): DayStats {
  const focusMinutes = daySessions.reduce((sum, s) => sum + s.actualMinutes, 0);
  const debriefs = daySessions.filter((s) => s.debriefCompleted).length;
  const unbrokenFocusLocks = daySessions.filter(isUnbrokenFocusLock).length;
  const focusGoal = effectiveFocusGoal(dailyGoal, log);
  const sGoal = syllabusGoal(dailyGoal);
  const wellness = wellnessBreakdown(log);

  const focusClosed = focusMinutes >= focusGoal;
  const syllabusClosed = debriefs >= sGoal;
  const wellnessClosed = wellness.total >= WELLNESS_GOAL_POINTS;
  const ringsClosed = Number(focusClosed) + Number(syllabusClosed) + Number(wellnessClosed);
  const allClosed = ringsClosed === 3;

  const rawXp = focusMinutes * XP_PER_MINUTE + debriefs * XP_PER_DEBRIEF + unbrokenFocusLocks * XP_FOCUS_LOCK_BONUS;
  const capped =
    wellness.total < WELLNESS_GOAL_POINTS / 2 || (log?.sleepHours != null && log.sleepHours < RECOVERY_SLEEP_THRESHOLD);
  const practiceXp = Math.max(0, Math.round(bonusXp));
  let xp = Math.round(rawXp * (allClosed ? BALANCE_MULTIPLIER : 1)) + practiceXp;
  if (capped) xp = Math.min(ANTI_BURNOUT_CAP, xp);

  return {
    date,
    focusMinutes,
    focusGoal,
    focusPct: focusGoal > 0 ? focusMinutes / focusGoal : 0,
    syllabusReps: debriefs,
    syllabusGoal: sGoal,
    syllabusPct: debriefs / sGoal,
    wellnessScore: wellness.total,
    wellnessPct: wellness.total / WELLNESS_GOAL_POINTS,
    ringsClosed,
    allClosed,
    unbrokenFocusLocks,
    rawXp,
    bonusXp: practiceXp,
    xp,
    capped,
    multiplied: allClosed,
    recoveryMode: isRecoveryDay(log),
    sessions: daySessions.length,
  };
}

export interface StatsIndex {
  get(date: ISODate): DayStats;
  earliest: ISODate | null;
}

export function buildStatsIndex(
  sessions: StudySession[],
  wellness: Record<ISODate, WellnessLog>,
  dailyGoal: number,
  bonusXp: Record<ISODate, number> = {},
): StatsIndex {
  const byDate = new Map<ISODate, StudySession[]>();
  let earliest: ISODate | null = null;
  for (const session of sessions) {
    if (!byDate.has(session.date)) byDate.set(session.date, []);
    byDate.get(session.date)!.push(session);
    if (!earliest || session.date < earliest) earliest = session.date;
  }
  for (const date of Object.keys(wellness)) if (!earliest || date < earliest) earliest = date;
  const cache = new Map<ISODate, DayStats>();
  return {
    earliest,
    get(date) {
      let stats = cache.get(date);
      if (!stats) {
        stats = computeDayStats(date, byDate.get(date) ?? [], wellness[date], dailyGoal, bonusXp[date] ?? 0);
        cache.set(date, stats);
      }
      return stats;
    },
  };
}

/** Consecutive days with the Focus ring closed, ending today (or yesterday if today is still open). */
export function computeStreak(index: StatsIndex, today: ISODate): number {
  if (!index.earliest) return 0;
  let cursor = index.get(today).focusPct >= 1 ? today : addDays(today, -1);
  let streak = 0;
  while (cursor >= index.earliest && streak < 400) {
    if (index.get(cursor).focusPct < 1) break;
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export interface WeeklySummary {
  xp: number;
  ringClosurePct: number;
  days: DayStats[];
  weekStart: ISODate;
}

export function weeklySummary(index: StatsIndex, today: ISODate): WeeklySummary {
  const weekStart = startOfWeek(today);
  const days: DayStats[] = [];
  for (let d = weekStart; d <= today; d = addDays(d, 1)) days.push(index.get(d));
  const rings = days.reduce((sum, day) => sum + day.ringsClosed, 0);
  return {
    xp: days.reduce((sum, day) => sum + day.xp, 0),
    ringClosurePct: Math.round((100 * rings) / Math.max(1, days.length * 3)),
    days,
    weekStart,
  };
}

export interface HeatCell {
  date: ISODate;
  level: 0 | 1 | 2 | 3 | 4;
  stats: DayStats | null;
  future: boolean;
}

export function heatmap(index: StatsIndex, today: ISODate, weeks = 12): HeatCell[][] {
  const firstMonday = addDays(startOfWeek(today), -(weeks - 1) * 7);
  const columns: HeatCell[][] = [];
  for (let w = 0; w < weeks; w += 1) {
    const column: HeatCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(firstMonday, w * 7 + d);
      if (date > today) {
        column.push({ date, level: 0, stats: null, future: true });
        continue;
      }
      const stats = index.get(date);
      let level: HeatCell['level'] = 0;
      if (stats.ringsClosed === 3) level = 4;
      else if (stats.ringsClosed === 2) level = 3;
      else if (stats.ringsClosed === 1) level = 2;
      else if (stats.sessions > 0) level = 1;
      column.push({ date, level, stats, future: false });
    }
    columns.push(column);
  }
  return columns;
}

// ── Personal records ────────────────────────────────────────────────────────

export interface PersonalRecord {
  subject: SubjectCode;
  best: number;
  date: ISODate;
  attempts: number;
  last: number;
}

export function personalRecords(sessions: StudySession[]): Partial<Record<SubjectCode, PersonalRecord>> {
  const records: Partial<Record<SubjectCode, PersonalRecord>> = {};
  const sorted = [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  for (const session of sorted) {
    if (session.paperScore == null) continue;
    const current = records[session.subject];
    if (!current) {
      records[session.subject] = {
        subject: session.subject,
        best: session.paperScore,
        date: session.date,
        attempts: 1,
        last: session.paperScore,
      };
    } else {
      current.attempts += 1;
      current.last = session.paperScore;
      if (session.paperScore > current.best) {
        current.best = session.paperScore;
        current.date = session.date;
      }
    }
  }
  return records;
}

export function bestScore(sessions: StudySession[], subject: SubjectCode): number | null {
  let best: number | null = null;
  for (const session of sessions) {
    if (session.subject === subject && session.paperScore != null && (best == null || session.paperScore > best)) {
      best = session.paperScore;
    }
  }
  return best;
}

// ── Readiness, taper and clashes ────────────────────────────────────────────

const RAG_WEIGHT = { green: 1, amber: 0.55, red: 0.15 } as const;

export function subjectReadiness(subject: SubjectCode, mastery: Record<string, TopicMastery>): number {
  const topics = subjectTopics(subject);
  if (topics.length === 0) return 0;
  const total = topics.reduce((sum, topic) => {
    const rating = mastery[topic.id]?.rag;
    return sum + (rating ? RAG_WEIGHT[rating] : 0);
  }, 0);
  return Math.round((100 * total) / topics.length);
}

export function topicsReadiness(topicIds: string[], mastery: Record<string, TopicMastery>): number {
  if (topicIds.length === 0) return 0;
  const total = topicIds.reduce((sum, id) => {
    const rating = mastery[id]?.rag;
    return sum + (rating ? RAG_WEIGHT[rating] : 0);
  }, 0);
  return Math.round((100 * total) / topicIds.length);
}

export function findTaper(exams: ExamPaper[], now: Date): TaperInfo | null {
  let best: TaperInfo | null = null;
  for (const paper of exams) {
    const startsAt = examStart(paper);
    const hoursLeft = (startsAt.getTime() - now.getTime()) / 3_600_000;
    if (hoursLeft <= 0 || hoursLeft > TAPER_WINDOW_HOURS) continue;
    if (!best || hoursLeft < best.hoursLeft) best = { paper, startsAt, hoursLeft };
  }
  return best;
}

export type ClashType = 'double' | 'clash';

export function examClashes(exams: ExamPaper[]): Map<string, { type: ClashType; others: ExamPaper[] }> {
  const byDate = new Map<ISODate, ExamPaper[]>();
  for (const paper of exams) {
    if (!byDate.has(paper.date)) byDate.set(paper.date, []);
    byDate.get(paper.date)!.push(paper);
  }
  const result = new Map<string, { type: ClashType; others: ExamPaper[] }>();
  for (const papers of byDate.values()) {
    if (papers.length < 2) continue;
    for (const paper of papers) {
      const others = papers.filter((p) => p.id !== paper.id);
      const type: ClashType = others.some((p) => p.session === paper.session) ? 'clash' : 'double';
      result.set(paper.id, { type, others });
    }
  }
  return result;
}

export interface CountdownTarget {
  id: string;
  kind: 'cycle' | 'official' | 'mock';
  title: string;
  subtitle: string;
  at: Date;
  subject: SubjectCode | null;
  readiness: number;
}

/** Cycle tests start at 08:30 on the test day; exam papers at their AM/PM session time. */
export function upcomingCountdowns(
  cycleTests: CycleTest[],
  exams: ExamPaper[],
  mastery: Record<string, TopicMastery>,
  now: Date,
  limit = 6,
): CountdownTarget[] {
  const targets: CountdownTarget[] = [];
  for (const test of cycleTests) {
    const at = dayStart(test.testDate);
    at.setHours(8, 30, 0, 0);
    if (at.getTime() <= now.getTime()) continue;
    targets.push({
      id: test.id,
      kind: 'cycle',
      title: test.name,
      subtitle: `${test.topicIds.length} topics`,
      at,
      subject: test.subjects[0] ?? null,
      readiness: topicsReadiness(test.topicIds, mastery),
    });
  }
  for (const paper of exams) {
    const at = examStart(paper);
    if (at.getTime() + paper.durationMinutes * 60_000 <= now.getTime()) continue;
    targets.push({
      id: paper.id,
      kind: paper.kind,
      title: paper.kind === 'mock' ? `Mock · ${paper.paperCode}` : paper.paperCode,
      subtitle: paper.paperName,
      at,
      subject: paper.subject,
      readiness: subjectReadiness(paper.subject, mastery),
    });
  }
  return targets.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, limit);
}

export function daysUntil(date: ISODate, today: ISODate): number {
  return diffDays(date, today);
}
