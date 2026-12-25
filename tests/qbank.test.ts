import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkBank } from '../lib/qbank/checks';
import { buildMatchSim, buildTopicDrill, buildWarmUp, inferMarkLossTags, paperTarget, setResult, topicReviews, weakTopics } from '../lib/qbank/drills';
import { evalRpn, toRpn } from '../lib/qbank/expr';
import { markQuestion } from '../lib/qbank/marking';
import { numericCorrect, parseNumber } from '../lib/qbank/numeric';
import { redoEntries, splitRedo } from '../lib/qbank/redo';
import { estimateGrade, gradeForPaper, subjectReference } from '../lib/qbank/reference';
import { allocate, inTopics, paperAccepts, pickQuickQuiz, pickTopicSet, planMock, seededRandom, styleOf, topicNumber } from '../lib/qbank/sets';
import { fromRow, toRow } from '../lib/qbank/split';
import { fillText, formatValue, optionOrder, templateValues } from '../lib/qbank/template';
import type { QuestionAttempt, QuestionDoc, QuestionFile, TemplateSpec } from '../lib/qbank/types';
import { validateFile } from '../lib/qbank/validate';
import { questionAttemptXp } from '../lib/xp';

const CONTENT = join(process.cwd(), 'content', 'qbank');

function loadBank(): QuestionDoc[] {
  if (!existsSync(CONTENT)) return [];
  const out: QuestionDoc[] = [];
  for (const subject of readdirSync(CONTENT)) {
    const dir = join(CONTENT, subject);
    if (!/^[0-9]{4}$/.test(subject)) continue;
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
      const file = JSON.parse(readFileSync(join(dir, name), 'utf8')) as QuestionFile;
      const result = validateFile(file);
      assert.deepEqual(result.errors, [], `${subject}/${name}`);
      out.push(...result.questions);
    }
  }
  return out;
}

test('formulas compile to RPN and evaluate like private.rpn_eval', () => {
  const names = new Set(['V', 'R', 'x', 'a', 'b']);
  assert.deepEqual(toRpn('V / R', names), ['V', 'R', '/']);
  assert.equal(evalRpn(toRpn('-x^2', names), { x: 3 }), -9);
  assert.equal(evalRpn(toRpn('2^-1', names), {}), 0.5);
  assert.equal(evalRpn(toRpn('sqrt(a*a + b*b)', names), { a: 3, b: 4 }), 5);
  assert.ok(Math.abs(evalRpn(toRpn('sin(30)', names), {}) - 0.5) < 1e-12);
  assert.equal(evalRpn(toRpn('2 * -3 + 1', names), {}), -5);
  assert.equal(evalRpn(toRpn('a - -b', names), { a: 1, b: 2 }), 3);
  assert.equal(evalRpn([2, 'neg', 2, '^'], {}), 4);
  for (const bad of ['V +', 'foo(2)', '(1', '1)', 'V R', 'sqrt 4', 'Q * 2']) assert.throws(() => toRpn(bad, names), bad);
});

test('seeded templates rebuild the same numbers as private.template_values', () => {
  const template: TemplateSpec = {
    vars: [
      { name: 'V', min: 2, max: 12, step: 0.5 },
      { name: 'R', min: 2, max: 10, step: 1 },
      { name: 't', min: 0.05, max: 0.95, step: 0.05 },
    ],
    derived: [
      { name: 'I', expr: 'V / R' },
      { name: 'Q', expr: 'I * t * 60' },
    ],
  };
  // Values returned by the database for the same template and seeds.
  const fromSql: [number, Record<string, number>][] = [
    [1, { V: 9, R: 7, t: 0.75, I: 1.28571428571429, Q: 57.8571428571431 }],
    [7, { V: 9, R: 3, t: 0.75, I: 3, Q: 135 }],
    [12345, { V: 5.5, R: 3, t: 0.45, I: 1.83333333333333, Q: 49.4999999999999 }],
    [999999, { V: 2, R: 7, t: 0.3, I: 0.285714285714286, Q: 5.14285714285715 }],
    [2147483646, { V: 5.5, R: 9, t: 0.45, I: 0.611111111111111, Q: 16.5 }],
    [-5, { V: 6, R: 4, t: 0.35, I: 1.5, Q: 31.5 }],
  ];
  for (const [seed, expected] of fromSql) {
    const values = templateValues(template, seed);
    for (const [name, value] of Object.entries(expected)) {
      assert.ok(Math.abs(values[name] - value) <= 1e-9 * Math.max(1, Math.abs(value)), `seed ${seed}: ${name} ${values[name]} vs ${value}`);
    }
  }
});

test('typed numbers are marked like private.numeric_correct', () => {
  const third = 8 / 3;
  assert.ok(numericCorrect('2.67', third));
  assert.ok(numericCorrect('2.7', third));
  assert.ok(!numericCorrect('3', third));
  assert.ok(numericCorrect('2.66', third));
  assert.ok(!numericCorrect('2.6', third));
  assert.ok(numericCorrect('1.3x10^-3', 0.00125));
  assert.ok(numericCorrect('1.25e-3', 0.00125));
  assert.ok(!numericCorrect('abc', 1));
  assert.ok(!numericCorrect('', 1));
  assert.ok(numericCorrect('12', 12.4));
  assert.ok(!numericCorrect('12', 12.6));
  assert.ok(numericCorrect(' -4.0 ', -4));
  assert.ok(numericCorrect('1,250', 1250));
  assert.ok(numericCorrect('0.21', 0.2, { abs: 0.01 }));
  assert.deepEqual(parseNumber('0.0350'), { value: 0.035, sigFigs: 3, place: 0.0001 });
});

test('marking and XP mirror submit_question_attempt', () => {
  const question: QuestionDoc = {
    id: '0625-4.2.4-999',
    subject: '0625',
    topicId: '0625-4.2.4',
    tier: 'core',
    type: 'structured',
    difficulty: 2,
    commandWords: ['Calculate'],
    stem: 't',
    parts: [
      { label: 'a', kind: 'mcq', marks: 1, options: ['a', 'b', 'c', 'd'], key: 1 },
      { label: 'b', kind: 'numeric', marks: 2, answer: 5, points: [{ text: 'x' }] },
      { label: 'c', kind: 'self', prompt: 'p', marks: 2, points: [{ text: 'x' }, { text: 'y' }] },
    ],
  };
  const marked = markQuestion(question, 1, [{ choice: 1 }, { value: '5.0' }, { selfMarks: 1 }]);
  assert.deepEqual([marked.marksAwarded, marked.autoMarks, marked.selfMarks, marked.maxMarks], [4, 3, 1, 5]);
  const wrong = markQuestion(question, 1, [{ choice: 0 }, { value: 'oops', selfMarks: 5 }, { selfMarks: 9 }]);
  assert.deepEqual([wrong.marksAwarded, wrong.autoMarks, wrong.selfMarks], [3, 0, 3]);
  assert.equal(questionAttemptXp(3, 1, 0), 3);
  assert.equal(questionAttemptXp(10, 0, 35), 5);
  assert.equal(questionAttemptXp(4, 0, 40), 0);
});

test('the Redo list spaces questions out and clears after three full-marks redos', () => {
  const day = (n: number) => new Date(Date.UTC(2026, 11, 1 + n, 10)).toISOString();
  const attempt = (n: number, marks: number): QuestionAttempt => ({
    id: `a${n}`, questionId: 'q1', subject: '0625', topicId: '0625-4.2.4', seed: 1, marksAwarded: marks, maxMarks: 2, xp: 0, date: day(n).slice(0, 10), at: day(n), setId: null,
  });
  let entries = redoEntries([attempt(0, 1)]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].dueAt, day(1));
  assert.equal(splitRedo(entries, new Date(day(0))).due.length, 0);
  assert.equal(splitRedo(entries, new Date(day(2))).due.length, 1);
  entries = redoEntries([attempt(0, 1), attempt(1, 2)]);
  assert.equal(entries[0].dueAt, day(4));
  assert.equal(redoEntries([attempt(0, 1), attempt(1, 2), attempt(4, 2), attempt(11, 2)]).length, 0);
  assert.equal(redoEntries([attempt(0, 2)]).length, 0, 'never missed, never listed');
  assert.equal(redoEntries([attempt(0, 1), attempt(1, 2), attempt(4, 0)])[0].streak, 0, 'a miss starts over');
});

test('templates fill text the way a mark scheme writes numbers', () => {
  const template: TemplateSpec = { vars: [{ name: 'V', min: 2, max: 12, step: 0.5 }, { name: 'R', min: 2, max: 10, step: 1 }], derived: [{ name: 'I', expr: 'V / R' }] };
  const values = templateValues(template, 1);
  assert.equal(fillText('{{V}} V across {{R}} Ω gives {{I}} A ({{I:2}})', template, values), '9.0 V across 7 Ω gives 1.29 A (1.3)');
  assert.equal(formatValue(0.00025), '2.5 × 10⁻⁴');
  assert.equal(formatValue(123456), '123000');
  assert.equal(formatValue(57.857), '57.9');
  const order = optionOrder(42, 4);
  assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
  assert.deepEqual(optionOrder(42, 4), order);
  assert.deepEqual(optionOrder(42, 4, true), [0, 1, 2, 3]);
});

test('every content file passes the schema and the automated checks', () => {
  const bank = loadBank();
  assert.ok(bank.length > 0, 'content/qbank has questions');
  const ids = new Set<string>();
  for (const q of bank) {
    assert.ok(!ids.has(q.id), `duplicate id ${q.id}`);
    ids.add(q.id);
  }
  const reports = checkBank(bank);
  const failed = [...reports].filter(([, r]) => !r.passed).map(([id, r]) => `${id}: ${r.checks.filter((c) => !c.ok).map((c) => `${c.name} ${c.detail ?? ''}`).join(', ')}`);
  assert.deepEqual(failed, []);
  for (const q of bank) {
    const round = fromRow(JSON.parse(JSON.stringify(toRow(q))) as Record<string, unknown>);
    assert.equal(JSON.stringify(markQuestion(round, 7, []).maxMarks), JSON.stringify(markQuestion(q, 7, []).maxMarks), q.id);
    assert.deepEqual(round.parts.map((p) => p.kind), q.parts.map((p) => p.kind), q.id);
  }
});

test('set builders mix types, respect tiers and wait for coverage before mocks', () => {
  const bank = loadBank();
  const topic = pickTopicSet(bank, { topicIds: ['0625-4.2.4'], count: 10 });
  assert.ok(topic.length > 0 && topic.length <= 10);
  assert.equal(new Set(topic.map((q) => q.id)).size, topic.length);
  assert.ok(topic.every((q) => q.topicId === '0625-4.2.4'));
  assert.ok(pickTopicSet(bank, { tier: 'core', count: 50 }).every((q) => q.tier === 'core'));
  assert.ok(pickQuickQuiz(bank, { count: 10 }).every((q) => q.parts.every((p) => p.kind !== 'self')));
  const weights = { '0625-4.2.4': 3, '0625-1.2': 5, '0625-3.1': 5, '0625-2.1.1': 5 };
  // The coverage gate: a bank covering only one topic can't build a whole-syllabus mock.
  const oneTopic = bank.filter((q) => q.topicId === '0625-4.2.4');
  assert.equal(planMock(oneTopic, { code: '0625/22', name: 'P2', minutes: 45, tier: 'extended', format: 'mcq', questions: 40 }, weights).questions, null);
  const slots = allocate({ a: 1, b: 2, c: 3 }, 40);
  assert.equal(Object.values(slots).reduce((s, n) => s + n, 0), 40);
});

test('Match Sims: every subject has papers with the real structure, built to the real total', () => {
  const bank = loadBank();
  const subjects = ['0417', '0450', '0500', '0520', '0530', '0580', '0607', '0610', '0620', '0625'] as const;
  for (const subject of subjects) {
    const ref = subjectReference(subject);
    assert.ok(ref, `${subject} has a reference file`);
    const own = bank.filter((q) => q.subject === subject);
    const topics = new Set(own.map((q) => q.topicId));
    for (const id of Object.keys(ref!.topicWeights)) assert.ok(topics.has(id), `${subject}: weight for unknown topic ${id}`);
    for (const code of Object.keys(ref!.gradeThresholds?.papers ?? {})) assert.ok(ref!.papers.some((p) => p.code === code), `${subject}: thresholds for unknown paper ${code}`);
    for (const paper of ref!.papers) {
      const plan = buildMatchSim(own, paper, ref!.topicWeights, { kind: 'syllabus' }, seededRandom(3));
      // The seven newer subjects all have enough questions for whole-syllabus papers.
      if (!['0610', '0620', '0625'].includes(subject)) assert.ok(plan.questions, `${paper.code}: ${plan.reason}`);
      if (!plan.questions) continue;
      assert.ok(plan.questions.every((q) => paperAccepts(paper, q)), `${paper.code}: only questions the paper can use`);
      assert.equal(new Set(plan.questions.map((q) => q.id)).size, plan.questions.length, `${paper.code}: no repeats`);
      if (!paper.sections && paper.format !== 'mcq') {
        assert.ok(Math.abs(plan.marks - paperTarget(paper)) <= 3 && !plan.short, `${paper.code}: ${plan.marks} of ${paperTarget(paper)} marks`);
        assert.equal(plan.minutes, paper.minutes);
      }
    }
  }

  // ICT Paper 3 stays on spreadsheets, websites and the skills they use; no multiple choice.
  const ict = subjectReference('0417')!;
  const p3 = buildMatchSim(bank.filter((q) => q.subject === '0417'), ict.papers.find((p) => p.code === '0417/32')!, ict.topicWeights, { kind: 'syllabus' }, seededRandom(5));
  assert.ok(p3.questions!.every((q) => inTopics(q.topicId, ['11', '12', '16', '20', '21']) && q.type !== 'mcq'));
  assert.ok(p3.questions!.some((q) => inTopics(q.topicId, ['20'])) && p3.questions!.some((q) => inTopics(q.topicId, ['21'])));

  // English Paper 1 is built question by question in paper order; Paper 2 is one directed writing task and one composition.
  const english = subjectReference('0500')!;
  const own = bank.filter((q) => q.subject === '0500');
  const reading = buildMatchSim(own, english.papers.find((p) => p.code === '0500/12')!, english.topicWeights, { kind: 'syllabus' }, seededRandom(7));
  assert.ok(reading.questions && !reading.short && Math.abs(reading.marks - 80) <= 3, `English Paper 1: ${reading.marks} marks`);
  const chapters = reading.questions.map((q) => Number(topicNumber(q.topicId).split('.')[0]));
  assert.deepEqual(chapters, [...chapters].sort((a, b) => a - b), 'sections come in paper order');
  assert.ok(chapters.every((c) => c <= 4), 'no writing-paper questions on the reading paper');
  const writing = buildMatchSim(own, english.papers.find((p) => p.code === '0500/22')!, english.topicWeights, { kind: 'syllabus' }, seededRandom(7));
  assert.equal(writing.questions?.length, 2);
  assert.ok(writing.questions!.every((q) => q.type === 'writing'));
  assert.ok(inTopics(writing.questions![0].topicId, ['5']) && inTopics(writing.questions![1].topicId, ['6.1', '6.2']));
  assert.ok(!writing.short && writing.minutes === 120);
  assert.equal(gradeForPaper('0500', '0500/22', 8, writing.marks), null, 'no grade for a paper without published-scale marks');

  // Language Writing papers use writing tasks only; Reading papers never do.
  const french = subjectReference('0520')!;
  const fr = bank.filter((q) => q.subject === '0520');
  const frWriting = buildMatchSim(fr, french.papers.find((p) => p.code === '0520/42')!, french.topicWeights, { kind: 'syllabus' }, seededRandom(2));
  const frReading = buildMatchSim(fr, french.papers.find((p) => p.code === '0520/22')!, french.topicWeights, { kind: 'syllabus' }, seededRandom(2));
  assert.ok(frWriting.questions!.every((q) => q.type === 'writing') && frReading.questions!.every((q) => q.type !== 'writing'));
  assert.equal(estimateGrade('0520', '0520/22', 100), 'A');
  assert.equal(estimateGrade('0580', '0580/42', 46), 'C');
});

test('Training drills: Warm-Up starts with Redo, Drill stays on topic, Match Sim keeps the paper structure', () => {
  const bank = loadBank();
  const redo = bank.filter((q) => q.type === 'structured').slice(0, 2).map((q) => q.id);
  const warm = buildWarmUp(bank, { redoIds: redo });
  assert.deepEqual(warm.questions.slice(0, 2).map((q) => q.id), redo);
  assert.ok(warm.minutes >= 15 && warm.minutes <= 25);
  assert.ok(warm.questions.slice(2).every((q) => q.parts.every((p) => p.kind !== 'self')));

  const drill = buildTopicDrill(bank, { topicId: '0625-4.2.4' });
  assert.ok(drill.questions.length > 0 && drill.questions.every((q) => q.topicId === '0625-4.2.4'));
  assert.ok(new Set(drill.questions.map(styleOf)).size >= 2, 'a drill mixes paper styles');
  assert.ok(drill.minutes <= 45);

  const reference = subjectReference('0625');
  assert.ok(reference);
  const paper = (code: string) => reference!.papers.find((p) => p.code === code)!;
  const electricity = ['0625-4.2.1', '0625-4.2.2', '0625-4.2.3', '0625-4.2.4', '0625-4.2.5', '0625-4.3.1', '0625-4.3.2', '0625-4.3.3', '0625-4.4'];
  // The coverage gate: whole-syllabus papers wait until enough of the syllabus has questions.
  const electricityOnly = bank.filter((q) => electricity.includes(q.topicId));
  assert.equal(buildMatchSim(electricityOnly, paper('0625/42'), reference!.topicWeights, { kind: 'syllabus' }).reason, 'coverage');
  const p6 = buildMatchSim(bank, paper('0625/62'), reference!.topicWeights, { kind: 'topics', topicIds: electricity });
  assert.ok(p6.questions && p6.questions.every((q) => styleOf(q) === 'practical'));
  assert.ok(p6.marks >= 37 && p6.marks <= 43 && !p6.short && p6.minutes === 60, `Paper 6: ${p6.marks} marks`);
  const p4 = buildMatchSim(bank, paper('0625/42'), reference!.topicWeights, { kind: 'topics', topicIds: electricity });
  assert.ok(p4.questions && p4.questions.every((q) => styleOf(q) === 'theory'));
  assert.ok(p4.marks >= 77 && p4.marks <= 83 && !p4.short, `Paper 4: ${p4.marks} marks`);
  const p2 = buildMatchSim(bank, paper('0625/22'), reference!.topicWeights, { kind: 'topics', topicIds: ['0625-4.2.4'] });
  assert.ok(p2.short && p2.questions!.length < 40 && p2.minutes < 45 && p2.minutes >= 10);

  assert.equal(estimateGrade('0625', '0625/42', 61.25), 'A');
  assert.equal(estimateGrade('0625', '0625/62', 50), 'D');
  assert.equal(estimateGrade('0625', '0625/62', 45), 'E');
  assert.equal(estimateGrade('0625', '0625/12', 90), 'C');
  assert.equal(estimateGrade('0625', undefined, 90), null);
  assert.equal(gradeForPaper('0625', '0625/62', 32, 40), 'A');
  assert.equal(gradeForPaper('0625', '0625/42', 49, 79), 'A', 'a paper within 3 marks of full length still gets a grade');
  assert.equal(gradeForPaper('0625', '0625/42', 30, 31), null, 'no grade for a shortened paper');

  const stored = {
    set: { id: 's', mode: 'mock' as const, subject: '0625' as const, topicIds: [], title: 't', items: [{ questionId: 't1-001', seed: 1, topicId: 't1', marks: 3 }, { questionId: 't2-001', seed: 1, topicId: 't2', marks: 4 }, { questionId: 't2-002', seed: 1 }], minutes: 45, createdAt: '' },
    progress: {
      index: 2, responses: {}, revealed: {}, attemptIds: {}, startedAt: '', finishedAt: null,
      results: {
        't1-001': { id: 'a', marksAwarded: 1, maxMarks: 3, autoMarks: 0, selfMarks: 1, xp: 0, date: '', parts: [{ awarded: 1, max: 3, correct: false, expected: 2 }] },
        't2-001': { id: 'b', marksAwarded: 0, maxMarks: 4, autoMarks: 0, selfMarks: 0, xp: 0, date: '', parts: [{ awarded: 0, max: 2, correct: false, expected: 5 }, { awarded: 0, max: 2, correct: null, expected: null }] },
      },
    },
  };
  assert.deepEqual(new Set(inferMarkLossTags(stored, true)), new Set(['calculation_slip', 'forgot_formula', 'misread_command_word', 'time_pressure']));
  assert.ok(!inferMarkLossTags(stored, false).includes('time_pressure'));
  assert.deepEqual(weakTopics(stored).map((w) => w.topicId), ['t2', 't1']);
  // Old sets without marks per item fall back to the answered marks.
  const result = setResult(stored)!;
  assert.equal(result.setMax, null);
  assert.equal(result.awarded, 1);
  assert.equal(result.accuracy, 1 / 7);
  const full = setResult({ ...stored, set: { ...stored.set, items: stored.set.items.map((i) => ({ ...i, marks: i.marks ?? 3 })) } })!;
  assert.equal(full.setMax, 10);
  assert.equal(full.paperRatio, 0.1, 'skipped questions count as zero on a Match Sim');
  assert.deepEqual(topicReviews(stored), [{ topicId: 't1', rag: 'red' }, { topicId: 't2', rag: 'red' }]);
  assert.deepEqual(topicReviews(stored, 4), [{ topicId: 't2', rag: 'red' }], 'thin evidence is ignored');
});
