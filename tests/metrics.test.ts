import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XP_FOCUS_LOCK_BONUS, XP_PER_DEBRIEF, XP_PER_MINUTE } from '../lib/constants';
import {
  buildStatsIndex,
  computeDayStats,
  computeStreak,
  effectiveFocusGoal,
  sessionXp,
  syllabusGoal,
  wellnessBreakdown,
} from '../lib/metrics';
import type { StudySession, WellnessLog } from '../lib/types';

function session(overrides: Partial<StudySession> = {}): StudySession {
  return {
    id: 's1',
    subject: '0625',
    topicId: null,
    intensity: 'drill',
    plannedMinutes: 45,
    actualMinutes: 45,
    startedAt: '2026-11-30T09:00:00.000Z',
    endedAt: '2026-11-30T09:45:00.000Z',
    date: '2026-11-30',
    confidence: null,
    paperScore: null,
    markLossTags: [],
    debriefCompleted: false,
    xpEarned: 0,
    taskId: null,
    source: 'timer',
    focusLock: false,
    distractionCount: 0,
    ...overrides,
  };
}

function checkIn(overrides: Partial<WellnessLog> = {}): WellnessLog {
  return {
    id: 'w1',
    date: '2026-11-30',
    sleepHours: 8,
    stress: 2,
    hydrationGlasses: 6,
    mood: 'calm',
    recoveryBreaks: 2,
    checkedInAt: null,
    ...overrides,
  };
}

// public.log_study_session() computes XP on the server with these same rates.
test('XP rates match the server: 1 per minute, 25 per debrief, 25 per unbroken Focus Lock', () => {
  assert.equal(XP_PER_MINUTE, 1);
  assert.equal(XP_PER_DEBRIEF, 25);
  assert.equal(XP_FOCUS_LOCK_BONUS, 25);
});

test('session XP: 45 min + debrief + unbroken Focus Lock = 95, the same as the server check', () => {
  assert.equal(sessionXp(session({ debriefCompleted: true, focusLock: true })), 95);
  assert.equal(sessionXp(session({ focusLock: true, distractionCount: 1 })), 45);
});

test('wellness score mirrors public.wellness_score()', () => {
  assert.equal(wellnessBreakdown(checkIn()).total, 100);
  assert.equal(wellnessBreakdown(checkIn({ sleepHours: 6, stress: 3, hydrationGlasses: 3, recoveryBreaks: 1 })).total, 53);
  assert.equal(wellnessBreakdown(null).total, 0);
});

test('recovery days lower the Focus goal by 25%, rounded to 5 minutes, never below 15', () => {
  assert.equal(effectiveFocusGoal(60, checkIn({ sleepHours: 5 })), 45);
  assert.equal(effectiveFocusGoal(90, checkIn({ stress: 4 })), 70);
  assert.equal(effectiveFocusGoal(60, checkIn()), 60);
  assert.equal(effectiveFocusGoal(15, checkIn({ sleepHours: 4 })), 15);
});

test('Syllabus goal is goal ÷ 30, kept between 2 and 4 debriefs', () => {
  assert.equal(syllabusGoal(15), 2);
  assert.equal(syllabusGoal(60), 2);
  assert.equal(syllabusGoal(90), 3);
  assert.equal(syllabusGoal(240), 4);
});

test('closing all three rings multiplies the day’s XP by 1.5', () => {
  const day = computeDayStats(
    '2026-11-30',
    [session({ actualMinutes: 40, debriefCompleted: true }), session({ id: 's2', actualMinutes: 25, debriefCompleted: true })],
    checkIn(),
    60,
  );
  assert.equal(day.allClosed, true);
  assert.equal(day.xp, 173); // (65 + 2 × 25) × 1.5 = 172.5 → 173, as in get_squad_leaderboard()
});

test('the anti-burnout cap holds XP at 120 after a short night', () => {
  const day = computeDayStats('2026-11-30', [session({ actualMinutes: 240, plannedMinutes: 240 }), session({ id: 's2', actualMinutes: 60 })], checkIn({ sleepHours: 5 }), 60);
  assert.equal(day.capped, true);
  assert.equal(day.xp, 120);
});

test('streaks count consecutive closed Focus rings, ending yesterday while today is open', () => {
  const sessions = ['2026-11-28', '2026-11-29', '2026-11-30'].map((date, i) => session({ id: `d${i}`, date, actualMinutes: 60 }));
  assert.equal(computeStreak(buildStatsIndex(sessions, {}, 60), '2026-12-01'), 3);
  const withToday = [...sessions, session({ id: 'today', date: '2026-12-01', actualMinutes: 60 })];
  assert.equal(computeStreak(buildStatsIndex(withToday, {}, 60), '2026-12-01'), 4);
  assert.equal(computeStreak(buildStatsIndex([], {}, 60), '2026-12-01'), 0);
});

test('practice XP joins the day after the balance multiplier, inside the anti-burnout cap', () => {
  const sessions = [session({ actualMinutes: 30, plannedMinutes: 30 })];
  const log = checkIn({ sleepHours: 8 });
  const base = computeDayStats('2026-11-30', sessions, log, 60);
  const withBonus = computeDayStats('2026-11-30', sessions, log, 60, 12);
  assert.equal(withBonus.bonusXp, 12);
  assert.equal(withBonus.xp, base.capped ? Math.min(120, base.xp + 12) : base.xp + 12);
  const tired = computeDayStats('2026-11-30', [session({ actualMinutes: 240, plannedMinutes: 240 }), session({ id: 's2', actualMinutes: 60 })], checkIn({ sleepHours: 5 }), 60, 40);
  assert.equal(tired.xp, 120);
});
