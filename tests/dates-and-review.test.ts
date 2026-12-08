import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, diffDays, rangeDays, startOfWeek } from '../lib/dates';
import { applyReview, newMastery } from '../lib/scheduler';

test('addDays crosses month, year and leap-day boundaries', () => {
  assert.equal(addDays('2026-01-31', 1), '2026-02-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('diffDays and rangeDays agree', () => {
  assert.equal(diffDays('2026-12-01', '2026-11-28'), 3);
  assert.deepEqual(rangeDays('2026-11-29', '2026-12-01'), ['2026-11-29', '2026-11-30', '2026-12-01']);
});

test('weeks start on Monday', () => {
  assert.equal(startOfWeek('2026-12-03'), '2026-11-30'); // Thursday
  assert.equal(startOfWeek('2026-12-06'), '2026-11-30'); // Sunday
  assert.equal(startOfWeek('2026-11-30'), '2026-11-30'); // Monday
});

test('spaced review: red comes back tomorrow, amber in 2 days, green in 3', () => {
  const base = newMastery('0625-4.1', '0625');
  assert.equal(applyReview(base, 'red', [], '2026-12-01', '2026-12-01T10:00:00Z').nextReviewOn, '2026-12-02');
  assert.equal(applyReview(base, 'amber', [], '2026-12-01', '2026-12-01T10:00:00Z').nextReviewOn, '2026-12-03');
  assert.equal(applyReview(base, 'green', [], '2026-12-01', '2026-12-01T10:00:00Z').nextReviewOn, '2026-12-04');
});

test('review intervals grow after repeated green ratings and stay within 60 days', () => {
  let topic = newMastery('0625-4.1', '0625');
  let day = '2026-12-01';
  const intervals: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    topic = applyReview(topic, 'green', [], day, `${day}T10:00:00Z`);
    intervals.push(topic.intervalDays);
    day = topic.nextReviewOn ?? day;
  }
  for (let i = 1; i < intervals.length; i += 1) assert.ok(intervals[i] >= intervals[i - 1]);
  assert.ok(intervals.every((days) => days >= 1 && days <= 60));
});

test('mark-loss tags are tallied on the topic', () => {
  const reviewed = applyReview(newMastery('0625-4.1', '0625'), 'amber', ['calculation_slip', 'time_pressure'], '2026-12-01', '2026-12-01T10:00:00Z');
  assert.equal(reviewed.errorCount, 2);
  assert.equal(reviewed.errorTags.calculation_slip, 1);
});
