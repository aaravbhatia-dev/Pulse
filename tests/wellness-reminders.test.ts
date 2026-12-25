import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_WELLNESS_REMINDERS, dueReminder } from '../lib/wellnessReminders';

const at = (hhmm: string, day = 21) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 11, day, h, m);
};
const emptyLog = { lastWaterAt: 0, snoozeUntil: 0, winddownOn: '', bedtimeOn: '' };
const p = DEFAULT_WELLNESS_REMINDERS; // water every 90 min from 08:00, bedtime 22:30

test('water reminders run in the day, respect the interval, snooze and goal', () => {
  assert.equal(dueReminder(p, emptyLog, at('07:30'), { hydrationDone: false }), null, 'not before the day starts');
  assert.equal(dueReminder(p, emptyLog, at('10:00'), { hydrationDone: false }), 'water');
  assert.equal(dueReminder(p, emptyLog, at('10:00'), { hydrationDone: true }), null, 'goal met');
  const recent = { ...emptyLog, lastWaterAt: at('09:00').getTime() };
  assert.equal(dueReminder(p, recent, at('10:00'), { hydrationDone: false }), null, 'only 60 of 90 minutes passed');
  assert.equal(dueReminder(p, recent, at('10:31'), { hydrationDone: false }), 'water');
  const snoozed = { ...emptyLog, snoozeUntil: at('10:20').getTime() };
  assert.equal(dueReminder(p, snoozed, at('10:10'), { hydrationDone: false }), null, 'snoozed');
  assert.equal(dueReminder({ ...p, water: false }, emptyLog, at('10:00'), { hydrationDone: false }), null, 'switched off');
});

test('sleep reminders: wind-down 30 minutes before bedtime, then bedtime, once a night', () => {
  assert.equal(dueReminder(p, emptyLog, at('21:59'), { hydrationDone: true }), null);
  assert.equal(dueReminder(p, emptyLog, at('22:05'), { hydrationDone: false }), 'winddown', 'no water during wind-down');
  const woundDown = { ...emptyLog, winddownOn: '2026-12-21' };
  assert.equal(dueReminder(p, woundDown, at('22:10'), { hydrationDone: false }), null);
  assert.equal(dueReminder(p, woundDown, at('22:40'), { hydrationDone: false }), 'bedtime');
  assert.equal(dueReminder(p, woundDown, at('01:15', 22), { hydrationDone: false }), 'bedtime', 'still up after midnight counts as the same night');
  const done = { ...woundDown, bedtimeOn: '2026-12-21' };
  assert.equal(dueReminder(p, done, at('01:15', 22), { hydrationDone: false }), null, 'shown once a night');
  assert.equal(dueReminder({ ...p, sleep: false }, emptyLog, at('23:00'), { hydrationDone: true }), null);
});

test('a bedtime after midnight still works', () => {
  const late = { ...p, bedtime: '00:30' };
  assert.equal(dueReminder(late, emptyLog, at('23:00'), { hydrationDone: true }), null);
  assert.equal(dueReminder(late, emptyLog, at('00:05', 22), { hydrationDone: true }), 'winddown');
  assert.equal(dueReminder(late, emptyLog, at('23:30'), { hydrationDone: false }), 'water', 'water runs until the wind-down');
});
