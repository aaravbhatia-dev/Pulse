import { AVATAR_COLORS, MARK_LOSS_TAGS, MODES } from './constants';
import { addDays, isWeekend, nextSeriesYear, rangeDays, seriesWindow, toISODate } from './dates';
import { createRng, hashString, uuid } from './id';
import { generateCycleTestPlan, newMastery } from './scheduler';
import { CHAPTERS, getTopic, SUBJECTS, subjectTopics } from './syllabus';
import type {
  CycleTest,
  CycleTestTask,
  ExamPaper,
  ExamSeries,
  Intensity,
  ISODate,
  MarkLossTag,
  Mood,
  Profile,
  StudyFitData,
  Rag,
  StudySession,
  SubjectCode,
  TopicMastery,
  WellnessLog,
} from './types';

export function blankProfile(id: string, now: Date = new Date()): Profile {
  return {
    id,
    displayName: '',
    avatarColor: AVATAR_COLORS[hashString(id) % AVATAR_COLORS.length],
    subjects: [],
    examSeries: 'may_june',
    examYear: nextSeriesYear('may_june', toISODate(now)),
    dailyFocusGoal: 90,
    theme: 'dark',
    onboarded: false,
    createdAt: now.toISOString(),
  };
}

export function emptyData(profile: Profile): StudyFitData {
  return { profile, sessions: [], mastery: {}, cycleTests: [], tasks: [], exams: [], wellness: {} };
}

type Rng = () => number;

const pick = <T,>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const between = (rng: Rng, min: number, max: number) => min + rng() * (max - min);
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

function weighted<T>(rng: Rng, entries: [T, number][]): T {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng() * total;
  for (const [value, w] of entries) {
    roll -= w;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

function atTime(date: ISODate, hour: number, minute: number): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute, 0, 0);
}

// ── Mastery ─────────────────────────────────────────────────────────────────

function seedMastery(rng: Rng, subjects: SubjectCode[], today: ISODate, now: Date): Record<string, TopicMastery> {
  const mastery: Record<string, TopicMastery> = {};
  for (const subject of subjects) {
    const topics = subjectTopics(subject);
    topics.forEach((topic, index) => {
      const progress = index / Math.max(1, topics.length - 1);
      if (rng() > 0.88 - 0.45 * progress) return; // later chapters are often not studied yet
      const greenP = 0.5 - 0.35 * progress;
      const redP = 0.14 + 0.2 * progress;
      const roll = rng();
      const rag: Rag = roll < greenP ? 'green' : roll < greenP + redP ? 'red' : 'amber';
      const tags: MarkLossTag[] = [];
      const tagCount = rag === 'red' ? 2 + Math.floor(rng() * 3) : rag === 'amber' ? Math.floor(rng() * 3) : 0;
      for (let i = 0; i < tagCount; i += 1) tags.push(pick(rng, MARK_LOSS_TAGS).id);
      const base = newMastery(topic.id, subject, rag);
      const errorTags: TopicMastery['errorTags'] = {};
      for (const tag of tags) errorTags[tag] = (errorTags[tag] ?? 0) + 1;
      const interval = rag === 'red' ? 1 : rag === 'amber' ? 3 : 8 + Math.floor(rng() * 12);
      const nextOffset =
        rag === 'red' ? Math.floor(between(rng, -2, 2)) : rag === 'amber' ? Math.floor(between(rng, -1, 5)) : Math.floor(between(rng, 3, 20));
      const reviewedDaysAgo = Math.floor(between(rng, 1, 30));
      mastery[topic.id] = {
        ...base,
        errorCount: tags.length,
        errorTags,
        reviewCount: 1 + Math.floor(rng() * 6),
        ease: rag === 'green' ? 2.5 : rag === 'amber' ? 2.2 : 1.8,
        intervalDays: interval,
        lastReviewedAt: new Date(now.getTime() - reviewedDaysAgo * 86_400_000).toISOString(),
        nextReviewOn: addDays(today, nextOffset),
      };
    });
  }
  return mastery;
}

// ── Cycle test ──────────────────────────────────────────────────────────────

function seedCycleTest(
  subjects: SubjectCode[],
  mastery: Record<string, TopicMastery>,
  today: ISODate,
  now: Date,
): { test: CycleTest; tasks: CycleTestTask[]; planStart: ISODate } {
  let name: string;
  let subject: SubjectCode;
  let topicIds: string[];
  if (subjects.includes('0625')) {
    subject = '0625';
    name = 'Cycle Test 2: Thermal Physics & Waves';
    topicIds = ['2.2.2', '2.2.3', '2.3.1', '2.3.2', '2.3.3', '3.1', '3.2.2', '3.2.3'].map((n) => `0625-${n}`);
  } else {
    subject = subjects[0];
    const chapters = CHAPTERS[subject].slice(1, 3);
    name = `Cycle Test 2: ${chapters.map((c) => c.title).join(' & ')}`;
    topicIds = chapters.flatMap((c) => c.topics.map((t) => t.id)).slice(0, 8);
  }

  const testDate = addDays(today, 9);
  const planStart = addDays(today, -3);
  // One rest day: the first Sunday inside the window (if any).
  const restDates = rangeDays(addDays(today, 1), addDays(testDate, -2))
    .filter((d) => new Date(`${d}T12:00:00`).getDay() === 0)
    .slice(0, 1);

  const test: CycleTest = {
    id: uuid(),
    name,
    testDate,
    subjects: [subject],
    topicIds,
    dailyMinutes: 100,
    restDates,
    createdAt: new Date(now.getTime() - 3 * 86_400_000).toISOString(),
  };

  const plan = generateCycleTestPlan({
    testDate,
    topicIds,
    dailyMinutes: test.dailyMinutes,
    restDates,
    startDate: planStart,
    mastery,
  });

  const yesterday = addDays(today, -1);
  let skippedOne = false;
  const tasks: CycleTestTask[] = plan.tasks.map((task) => {
    let completed = task.date < today;
    // Leave one of yesterday's tasks open so "carried over" shows in the queue.
    if (completed && task.date === yesterday && !skippedOne && task.kind !== 'sim') {
      completed = false;
      skippedOne = true;
    }
    return {
      id: uuid(),
      cycleTestId: test.id,
      date: task.date,
      subject: task.subject,
      topicId: task.topicId,
      kind: task.kind,
      intensity: task.intensity,
      minutes: task.minutes,
      title: task.title,
      order: task.order,
      completed,
      completedAt: completed ? atTime(task.date, 18, 30).toISOString() : null,
    };
  });
  return { test, tasks, planStart };
}

// ── Exams ───────────────────────────────────────────────────────────────────

const PAPER_PICKS: Record<SubjectCode, string[]> = {
  '0580': ['0580/22', '0580/42'],
  '0607': ['0607/22', '0607/42', '0607/62'],
  '0625': ['0625/22', '0625/42', '0625/62'],
  '0620': ['0620/22', '0620/42', '0620/62'],
  '0610': ['0610/22', '0610/42', '0610/62'],
  '0450': ['0450/12', '0450/22'],
  '0520': ['0520/12', '0520/22', '0520/42'],
  '0530': ['0530/12', '0530/22', '0530/42'],
  '0417': ['0417/12', '0417/22', '0417/32'],
  '0500': ['0500/12', '0500/22'],
};

function seedExams(
  rng: Rng,
  subjects: SubjectCode[],
  series: ExamSeries,
  year: number,
  today: ISODate,
  mockSubject: SubjectCode,
): ExamPaper[] {
  const window = seriesWindow(series, year);
  const start = window.start > today ? window.start : addDays(today, 14);
  const end = window.end > start ? window.end : addDays(start, 40);
  const weekdays = rangeDays(start, end).filter((d) => !isWeekend(d));

  const papers = subjects.flatMap((subject) =>
    PAPER_PICKS[subject]
      .map((code) => SUBJECTS[subject].papers.find((p) => p.code === code))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((template) => ({ subject, template })),
  );
  // Interleave subjects so papers of one subject are spread out.
  papers.sort((a, b) => a.template.code.slice(-2).localeCompare(b.template.code.slice(-2)) || (rng() < 0.5 ? -1 : 1));

  const step = Math.max(1, Math.floor(weekdays.length / Math.max(1, papers.length)));
  const exams: ExamPaper[] = papers.map(({ subject, template }, index) => ({
    id: uuid(),
    subject,
    paperCode: template.code,
    paperName: template.name,
    date: weekdays[Math.min(weekdays.length - 1, index * step)],
    session: index % 2 === 0 ? 'AM' : 'PM',
    durationMinutes: template.minutes,
    kind: 'official',
    series,
    notes: 'Sample date: replace with your official Cambridge timetable.',
  }));

  // Create one realistic same-day double (AM + PM) between two different subjects.
  const a = exams.find((e) => e.paperCode.endsWith('/42'));
  const b = exams.find((e) => a && e.subject !== a.subject && e.paperCode.endsWith('/22'));
  if (a && b) {
    b.date = a.date;
    b.session = a.session === 'AM' ? 'PM' : 'AM';
  }

  const mockTemplate =
    SUBJECTS[mockSubject].papers.find((p) => p.code === PAPER_PICKS[mockSubject][0]) ?? SUBJECTS[mockSubject].papers[0];
  exams.push({
    id: uuid(),
    subject: mockSubject,
    paperCode: mockTemplate.code,
    paperName: mockTemplate.name,
    date: addDays(today, 2),
    session: 'AM',
    durationMinutes: mockTemplate.minutes,
    kind: 'mock',
    series: null,
    notes: 'School mock: same format as the real paper.',
  });

  return exams.sort((x, y) => x.date.localeCompare(y.date) || x.session.localeCompare(y.session));
}

// ── Sessions & wellness history ─────────────────────────────────────────────

function makeSession(
  rng: Rng,
  date: ISODate,
  start: Date,
  subject: SubjectCode,
  topicId: string | null,
  intensity: Intensity,
  plannedMinutes: number,
  trend: number,
  mastery: Record<string, TopicMastery>,
  taskId: string | null,
): StudySession {
  const fullLength = rng() < 0.82;
  const actualMinutes = fullLength ? plannedMinutes : Math.max(10, Math.round(plannedMinutes * between(rng, 0.6, 0.95)));
  const debriefCompleted = rng() < 0.9;
  const rating = topicId ? mastery[topicId]?.rag : undefined;
  const confidence: Rag | null = debriefCompleted
    ? rating === 'green'
      ? weighted(rng, [['green', 7], ['amber', 3]])
      : rating === 'red'
        ? weighted(rng, [['red', 5], ['amber', 4], ['green', 1]])
        : weighted(rng, [['amber', 5], ['green', 3], ['red', 2]])
    : null;
  const paperScore =
    debriefCompleted && intensity !== 'warmup' && rng() < 0.55
      ? Math.round(Math.min(97, Math.max(38, 58 + 28 * trend + between(rng, -9, 9))))
      : null;
  const markLossTags: MarkLossTag[] = [];
  if (confidence === 'red' || confidence === 'amber') {
    const count = 1 + (rng() < 0.35 ? 1 : 0);
    for (let i = 0; i < count; i += 1) {
      const tag = pick(rng, MARK_LOSS_TAGS).id;
      if (!markLossTags.includes(tag)) markLossTags.push(tag);
    }
  }
  const end = new Date(start.getTime() + actualMinutes * 60_000);
  return {
    id: uuid(),
    subject,
    topicId,
    intensity,
    plannedMinutes,
    actualMinutes,
    startedAt: start.toISOString(),
    endedAt: end.toISOString(),
    date,
    confidence,
    paperScore,
    markLossTags,
    debriefCompleted,
    xpEarned: actualMinutes + (debriefCompleted ? 25 : 0),
    taskId,
    source: 'timer',
    // Demo history predates Focus Lock, so none of it earns the bonus.
    focusLock: false,
    distractionCount: 0,
  };
}

function seedWellness(rng: Rng, date: ISODate, trend: number): WellnessLog | null {
  if (rng() > 0.86) return null;
  const rough = rng() < 0.08;
  const sleepHours = rough ? roundTo(between(rng, 4.5, 5.8), 0.5) : roundTo(Math.min(9.5, between(rng, 6.4, 8.8) + trend * 0.3), 0.5);
  const stress = rough ? weighted(rng, [[4, 3], [5, 1]]) : weighted(rng, [[1, 2], [2, 5], [3, 3], [4, 1]]);
  const mood: Mood = rough
    ? weighted<Mood>(rng, [['drained', 3], ['anxious', 2]])
    : weighted<Mood>(rng, [['energised', 2], ['calm', 4], ['okay', 3], ['anxious', 1]]);
  return {
    id: uuid(),
    date,
    sleepHours,
    stress,
    hydrationGlasses: Math.round(between(rng, 3, 8.4)),
    mood,
    recoveryBreaks: Math.floor(between(rng, 0, 3.6)),
    checkedInAt: atTime(date, 7, 10 + Math.floor(rng() * 40)).toISOString(),
  };
}

export function generateDemoData(profile: Profile, now: Date = new Date()): Omit<StudyFitData, 'profile'> {
  const rng = createRng(hashString(`${profile.id}:${profile.subjects.join(',')}`));
  const today = toISODate(now);
  const subjects: SubjectCode[] = profile.subjects.length > 0 ? profile.subjects : ['0580', '0625'];

  const mastery = seedMastery(rng, subjects, today, now);
  const { test, tasks, planStart } = seedCycleTest(subjects, mastery, today, now);
  const mockSubject = subjects.find((s) => s !== test.subjects[0]) ?? subjects[0];
  const exams = seedExams(rng, subjects, profile.examSeries, profile.examYear, today, mockSubject);

  const sessions: StudySession[] = [];
  const wellness: Record<ISODate, WellnessLog> = {};
  const HISTORY_DAYS = 84;
  const MOMENTUM_DAYS = 8; // the last week+ always closes the Focus ring → a live streak
  const goal = profile.dailyFocusGoal;

  const freeSession = (date: ISODate, clock: Date, trend: number, intensity?: Intensity): StudySession => {
    const mode = intensity ?? weighted<Intensity>(rng, [['warmup', 45], ['drill', 40], ['match', 15]]);
    const subject = pick(rng, subjects);
    const rated = subjectTopics(subject).filter((t) => mastery[t.id]);
    const topicId = mode === 'match' ? null : (rated.length > 0 ? pick(rng, rated) : pick(rng, subjectTopics(subject))).id;
    return makeSession(rng, date, clock, subject, topicId, mode, MODES[mode].minutes, trend, mastery, null);
  };

  for (let k = HISTORY_DAYS; k >= 1; k -= 1) {
    const date = addDays(today, -k);
    const trend = 1 - k / HISTORY_DAYS;
    const momentum = k <= MOMENTUM_DAYS;
    const log = seedWellness(rng, date, trend);
    if (log) wellness[date] = log;

    const daySessions: StudySession[] = [];
    let clock: Date;

    if (date >= planStart) {
      // Days covered by the cycle test plan replay the plan's completed tasks.
      clock = atTime(date, 17, 15);
      for (const task of tasks.filter((t) => t.date === date && t.completed)) {
        const session = makeSession(rng, date, clock, task.subject, task.topicId, task.intensity, task.minutes, trend, mastery, task.id);
        daySessions.push({ ...session, actualMinutes: task.minutes, xpEarned: task.minutes + (session.debriefCompleted ? 25 : 0) });
        clock = new Date(clock.getTime() + (task.minutes + 10) * 60_000);
      }
    } else {
      const weekend = isWeekend(date);
      const studyChance = (weekend ? 0.5 : 0.66) + 0.26 * trend;
      if (!momentum && rng() > studyChance) continue;
      const count = 1 + (rng() < 0.6 ? 1 : 0) + (rng() < 0.22 ? 1 : 0);
      clock = weekend ? atTime(date, 10, Math.floor(rng() * 50)) : atTime(date, 17, Math.floor(rng() * 50));
      for (let i = 0; i < count; i += 1) {
        const session = freeSession(date, clock, trend);
        daySessions.push(session);
        clock = new Date(new Date(session.endedAt).getTime() + Math.floor(between(rng, 10, 25)) * 60_000);
      }
    }

    if (momentum) {
      let minutes = daySessions.reduce((sum, s) => sum + s.actualMinutes, 0);
      while (minutes < goal) {
        const session = freeSession(date, clock, trend, minutes + 25 >= goal ? 'warmup' : 'drill');
        const full: StudySession = {
          ...session,
          actualMinutes: session.plannedMinutes,
          endedAt: new Date(new Date(session.startedAt).getTime() + session.plannedMinutes * 60_000).toISOString(),
          xpEarned: session.plannedMinutes + (session.debriefCompleted ? 25 : 0),
        };
        daySessions.push(full);
        minutes += full.actualMinutes;
        clock = new Date(clock.getTime() + (full.actualMinutes + 15) * 60_000);
      }
    }
    sessions.push(...daySessions);
  }

  // Today: a pre-school Warm-Up already done, some water and one recovery break,
  // but no vitals check-in yet (so the Wellness ring invites one).
  if (now.getHours() >= 8) {
    const redTopic = Object.values(mastery).find((m) => m.rag === 'red' && subjects.includes(m.subject));
    const topicId = redTopic?.topicId ?? subjectTopics(subjects[0])[0].id;
    const topic = getTopic(topicId);
    const start = atTime(today, 7, 0);
    const session = makeSession(rng, today, start, topic?.subject ?? subjects[0], topicId, 'warmup', 25, 1, mastery, null);
    sessions.push({
      ...session,
      actualMinutes: 25,
      endedAt: new Date(start.getTime() + 25 * 60_000).toISOString(),
      debriefCompleted: true,
      confidence: 'amber',
      xpEarned: 50,
    });
    if (mastery[topicId]) {
      mastery[topicId] = { ...mastery[topicId], rag: 'amber', reviewCount: mastery[topicId].reviewCount + 1, nextReviewOn: addDays(today, 2) };
    }
  }
  wellness[today] = {
    id: uuid(),
    date: today,
    sleepHours: null,
    stress: null,
    hydrationGlasses: 3,
    mood: null,
    recoveryBreaks: 1,
    checkedInAt: null,
  };

  sessions.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return { sessions, mastery, cycleTests: [test], tasks, exams, wellness };
}
