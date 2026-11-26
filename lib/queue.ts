import { MODES, RAG_META } from './constants';
import { diffDays, formatCountdownShort, countdownParts } from './dates';
import { effectiveFocusGoal, findTaper, isRecoveryDay } from './metrics';
import { getTopic, SUBJECTS, subjectTopics, topicLabel } from './syllabus';
import type {
  CycleTest,
  CycleTestTask,
  ExamPaper,
  ISODate,
  Profile,
  QueueItem,
  Rag,
  StudySession,
  TaperInfo,
  TopicMastery,
  WellnessLog,
} from './types';

export interface QueueContext {
  today: ISODate;
  now: Date;
  profile: Profile;
  tasks: CycleTestTask[];
  cycleTests: CycleTest[];
  mastery: Record<string, TopicMastery>;
  sessions: StudySession[];
  wellnessLog: WellnessLog | undefined;
  exams: ExamPaper[];
}

export interface TrainingQueue {
  items: QueueItem[];
  recovery: boolean;
  taper: TaperInfo | null;
  goal: number;
  minutesDone: number;
  plannedMinutes: number;
  swaps: number;
}

const RAG_RANK: Record<Rag, number> = { red: 0, amber: 1, green: 2 };

function fromTask(task: CycleTestTask, test: CycleTest | undefined, today: ISODate): QueueItem {
  const carriedOver = task.date < today;
  const testName = test ? test.name.split(':')[0] : 'Cycle Test';
  return {
    id: task.id,
    source: 'cycle',
    subject: task.subject,
    topicId: task.topicId,
    intensity: task.intensity,
    minutes: task.minutes,
    title: task.title,
    subtitle: carriedOver ? `Carried over · ${testName}` : testName,
    taskId: task.id,
    completed: task.completed,
    carriedOver,
    adapted: null,
    optional: false,
  };
}

/** Weakest rated topic in a subject (red before amber), else its first topic. */
function weakestTopic(subject: QueueItem['subject'], mastery: Record<string, TopicMastery>): string | null {
  const topics = subjectTopics(subject);
  let pick: TopicMastery | null = null;
  for (const topic of topics) {
    const m = mastery[topic.id];
    if (m && m.rag !== 'green' && (!pick || RAG_RANK[m.rag] < RAG_RANK[pick.rag] || m.errorCount > pick.errorCount)) {
      pick = m;
    }
  }
  return pick?.topicId ?? topics[0]?.id ?? null;
}

export function buildTrainingQueue(ctx: QueueContext): TrainingQueue {
  const { today, now, profile, mastery } = ctx;
  const recovery = isRecoveryDay(ctx.wellnessLog);
  const goal = effectiveFocusGoal(profile.dailyFocusGoal, ctx.wellnessLog);
  const taper = findTaper(ctx.exams, now);
  const testsById = new Map(ctx.cycleTests.map((test) => [test.id, test]));
  const activeTestIds = new Set(ctx.cycleTests.filter((test) => test.testDate >= today).map((test) => test.id));
  const todaysSessions = ctx.sessions.filter((session) => session.date === today);
  const minutesDone = todaysSessions.reduce((sum, s) => sum + s.actualMinutes, 0);

  // 1. Today's cycle test tasks, then up to two carried-over misses from the last 3 days.
  const todayTasks = ctx.tasks
    .filter((task) => task.date === today && activeTestIds.has(task.cycleTestId))
    .sort((a, b) => a.order - b.order);
  const carried = ctx.tasks
    .filter(
      (task) =>
        !task.completed &&
        task.date < today &&
        diffDays(today, task.date) <= 3 &&
        task.kind !== 'recap' &&
        activeTestIds.has(task.cycleTestId),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || a.order - b.order)
    .slice(0, 2);

  const items: QueueItem[] = [...todayTasks, ...carried].map((task) =>
    fromTask(task, testsById.get(task.cycleTestId), today),
  );
  const queuedTopics = new Set(items.map((item) => item.topicId).filter(Boolean) as string[]);

  // 2. Spaced-repetition reviews that are due (weakest first).
  const due = Object.values(mastery)
    .filter(
      (m) =>
        m.nextReviewOn != null &&
        m.nextReviewOn <= today &&
        profile.subjects.includes(m.subject) &&
        !queuedTopics.has(m.topicId),
    )
    .sort((a, b) => RAG_RANK[a.rag] - RAG_RANK[b.rag] || (a.nextReviewOn ?? '').localeCompare(b.nextReviewOn ?? ''));
  const spacedSlots = todayTasks.length >= 3 ? 1 : 2;
  for (const m of due.slice(0, spacedSlots)) {
    const overdue = diffDays(today, m.nextReviewOn ?? today);
    items.push({
      id: `sr:${m.topicId}`,
      source: 'spaced',
      subject: m.subject,
      topicId: m.topicId,
      intensity: 'warmup',
      minutes: MODES.warmup.minutes,
      title: `Active Recall: ${topicLabel(m.topicId)}`,
      subtitle: `Spaced review · ${RAG_META[m.rag].short}${overdue > 0 ? ` · ${overdue}d overdue` : ''}`,
      taskId: null,
      completed: false,
      carriedOver: false,
      adapted: null,
      optional: false,
    });
    queuedTopics.add(m.topicId);
  }

  // Free sessions logged today show up as completed reps.
  for (const session of todaysSessions) {
    if (session.taskId || !session.topicId || queuedTopics.has(session.topicId)) continue;
    queuedTopics.add(session.topicId);
    items.push({
      id: `done:${session.id}`,
      source: 'spaced',
      subject: session.subject,
      topicId: session.topicId,
      intensity: session.intensity,
      minutes: session.actualMinutes,
      title: `${MODES[session.intensity].label}: ${topicLabel(session.topicId)}`,
      subtitle: 'Logged today',
      taskId: null,
      completed: true,
      carriedOver: false,
      adapted: null,
      optional: false,
    });
  }

  // 3. Nothing planned? Suggest the weakest work per subject.
  if (items.filter((item) => !item.completed).length === 0 && profile.subjects.length > 0) {
    const subjects = profile.subjects.slice(0, 2);
    subjects.forEach((subject, index) => {
      const topicId = weakestTopic(subject, mastery);
      const intensity = index === 0 ? 'warmup' : 'drill';
      items.push({
        id: `suggest:${subject}:${intensity}`,
        source: 'suggested',
        subject,
        topicId,
        intensity,
        minutes: MODES[intensity].minutes,
        title: `${MODES[intensity].label}: ${topicLabel(topicId)}`,
        subtitle: `Suggested · ${SUBJECTS[subject].short} weak spot`,
        taskId: null,
        completed: false,
        carriedOver: false,
        adapted: null,
        optional: false,
      });
    });
  }

  let swaps = 0;

  // 4. Exam Taper Mode: heavy timed work becomes light recall, sleep comes first.
  if (taper) {
    const paper = taper.paper;
    const taperTopic = weakestTopic(paper.subject, mastery);
    if (!items.some((item) => item.source === 'taper')) {
      items.unshift({
        id: `taper:${paper.id}`,
        source: 'taper',
        subject: paper.subject,
        topicId: taperTopic,
        intensity: 'warmup',
        minutes: MODES.warmup.minutes,
        title: `Taper Recall: ${SUBJECTS[paper.subject].short} ${paper.paperCode}`,
        subtitle: `Light active recall · exam in ${formatCountdownShort(countdownParts(taper.startsAt, now))}`,
        taskId: null,
        completed: todaysSessions.some((s) => s.subject === paper.subject && s.intensity === 'warmup'),
        carriedOver: false,
        adapted: 'taper',
        optional: false,
      });
    }
    for (const item of items) {
      if (item.completed || item.source === 'taper') continue;
      const sameSubject = item.subject === paper.subject;
      if (item.intensity === 'match' || (sameSubject && item.intensity === 'drill')) {
        const topic = getTopic(item.topicId);
        item.intensity = 'warmup';
        item.minutes = MODES.warmup.minutes;
        item.title = topic ? `Active Recall: ${topic.number} ${topic.title}` : `Light Recall: ${SUBJECTS[item.subject].short} key ideas`;
        item.adapted = 'taper';
        swaps += 1;
      }
    }
  }

  // 5. Recovery day: no Match Sims, Warm-Ups float to the top.
  if (recovery) {
    for (const item of items) {
      if (item.completed || item.intensity !== 'match') continue;
      const topic = getTopic(item.topicId);
      item.intensity = 'warmup';
      item.minutes = MODES.warmup.minutes;
      item.title = topic ? `Active Recall: ${topic.number} ${topic.title}` : `Light Recall: ${SUBJECTS[item.subject].short} key ideas`;
      item.adapted = item.adapted ?? 'recovery';
      swaps += 1;
    }
  }

  // 6. Order: open work (warm-ups first on recovery days), optional extras, then completed.
  const rank = (item: QueueItem) => {
    if (item.completed) return 3;
    if (item.optional) return 2;
    if (item.source === 'taper') return 0;
    return recovery && item.intensity !== 'warmup' ? 1.5 : 1;
  };
  items.sort((a, b) => rank(a) - rank(b));

  // 7. Anything beyond today's (possibly reduced) focus budget is optional.
  let budget = Math.max(0, goal - minutesDone);
  for (const item of items) {
    if (item.completed) continue;
    if (budget <= 0) item.optional = true;
    budget -= item.minutes;
  }
  items.sort((a, b) => rank(a) - rank(b));

  const plannedMinutes = items.filter((item) => !item.completed && !item.optional).reduce((s, i) => s + i.minutes, 0);
  return { items, recovery, taper, goal, minutesDone, plannedMinutes, swaps };
}
