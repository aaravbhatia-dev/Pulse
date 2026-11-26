import { addDays, diffDays, rangeDays } from './dates';
import { getTopic, SUBJECTS } from './syllabus';
import type {
  CycleTestTask,
  Intensity,
  ISODate,
  MarkLossTag,
  Rag,
  SubjectCode,
  TaskKind,
  TopicMastery,
} from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Cycle Test spaced-repetition scheduler
//
// 1. Study days run from the start date up to the day before the test, minus
//    rest days. The final study day is reserved for a light pre-test recap.
// 2. Every topic gets a rep ladder sized by current mastery. Revision mixes
//    active recall with topical past-paper questions:
//      red   → learn · past papers (+1d) · recall (+3d) · [past papers (+6d)]
//      amber → recall · past papers (+2d) · [past papers (+5d)]
//      green → past papers
//    Bracketed reps are optional and only scheduled into spare capacity.
// 3. Weak topics start first so they get the widest spacing. Subjects are
//    interleaved, first touches are spread over the first ~55% of the window,
//    and ladders compress proportionally when the window is short.
// 4. Placement is greedy against a per-day minute budget: forward to the next
//    free day, then backward; drills shrink to 25-minute mini sets before a
//    rep is dropped. One full timed past paper per subject is reserved in the
//    last stretch before the test when there are 4+ study days and 90+ min/day.
// 5. Daily study is capped at 4 hours.
// ─────────────────────────────────────────────────────────────────────────────

export interface SchedulerInput {
  testDate: ISODate;
  topicIds: string[];
  dailyMinutes: number;
  restDates: ISODate[];
  startDate: ISODate;
  mastery: Record<string, TopicMastery | undefined>;
}

export interface PlannedTask {
  date: ISODate;
  subject: SubjectCode;
  topicId: string | null;
  kind: TaskKind;
  intensity: Intensity;
  minutes: number;
  title: string;
  order: number;
}

export interface SchedulePlan {
  tasks: PlannedTask[];
  studyDays: ISODate[];
  recapDate: ISODate | null;
  totalMinutes: number;
  droppedReps: number;
  shortenedReps: number;
  warnings: string[];
}

interface RepSpec {
  kind: TaskKind;
  intensity: Intensity;
  minutes: number;
  offset: number;
  optional: boolean;
}

const MINI_DRILL_MINUTES = 25;
/** Longest study day the planner will schedule (4 hours). */
export const MAX_DAILY_STUDY_MINUTES = 240;
const FULL_PAPER_MINUTES = 90;
/** Main study days needed before a full past paper is reserved. */
const FULL_PAPER_MIN_DAYS = 4;
const KIND_ORDER: Record<TaskKind, number> = { sim: 0, drill: 1, learn: 2, review: 3, recap: 4 };

export function repLadder(rag: Rag | null): RepSpec[] {
  if (rag === 'red') {
    return [
      { kind: 'learn', intensity: 'warmup', minutes: 25, offset: 0, optional: false },
      { kind: 'drill', intensity: 'drill', minutes: 45, offset: 1, optional: false },
      { kind: 'review', intensity: 'warmup', minutes: 25, offset: 3, optional: false },
      { kind: 'drill', intensity: 'drill', minutes: 45, offset: 6, optional: true },
    ];
  }
  if (rag === 'green') {
    return [{ kind: 'drill', intensity: 'drill', minutes: 45, offset: 0, optional: false }];
  }
  return [
    { kind: 'review', intensity: 'warmup', minutes: 25, offset: 0, optional: false },
    { kind: 'drill', intensity: 'drill', minutes: 45, offset: 2, optional: false },
    { kind: 'drill', intensity: 'drill', minutes: 45, offset: 5, optional: true },
  ];
}

function weight(rag: Rag | null): number {
  if (rag === 'red') return 3;
  if (rag === 'green') return 1;
  return 2;
}

function taskTitle(kind: TaskKind, subject: SubjectCode, topicId: string | null, shortened = false): string {
  const topic = getTopic(topicId);
  const label = topic ? `${topic.number} ${topic.title}` : SUBJECTS[subject].short;
  switch (kind) {
    case 'learn':
      return `Learn: ${label}`;
    case 'review':
      return `Active Recall: ${label}`;
    case 'drill':
      return `Past Papers: ${label}${shortened ? ' (mini set)' : ''}`;
    case 'sim':
      return `Full Past Paper: ${SUBJECTS[subject].short} (timed, one sitting)`;
    case 'recap':
      return `Pre-test Recap: ${SUBJECTS[subject].short}`;
    default:
      return label;
  }
}

/** Orders topics weakest-first, interleaving subjects within each mastery band. */
function prioritise(topicIds: string[], mastery: SchedulerInput['mastery']): string[] {
  const bands = new Map<number, Map<SubjectCode, string[]>>();
  for (const id of topicIds) {
    const topic = getTopic(id);
    if (!topic) continue;
    const w = weight(mastery[id]?.rag ?? null);
    if (!bands.has(w)) bands.set(w, new Map());
    const bySubject = bands.get(w)!;
    if (!bySubject.has(topic.subject)) bySubject.set(topic.subject, []);
    bySubject.get(topic.subject)!.push(id);
  }
  const ordered: string[] = [];
  for (const w of [3, 2, 1]) {
    const bySubject = bands.get(w);
    if (!bySubject) continue;
    const queues = [...bySubject.values()];
    let added = true;
    while (added) {
      added = false;
      for (const queue of queues) {
        const next = queue.shift();
        if (next) {
          ordered.push(next);
          added = true;
        }
      }
    }
  }
  return ordered;
}

export function generateCycleTestPlan(input: SchedulerInput): SchedulePlan {
  const { testDate, startDate, mastery } = input;
  const dailyMinutes = Math.min(MAX_DAILY_STUDY_MINUTES, Math.max(15, Math.round(input.dailyMinutes)));
  const rest = new Set(input.restDates);
  const warnings: string[] = [];
  const topicIds = [...new Set(input.topicIds)].filter((id) => getTopic(id));

  const lastStudyDay = addDays(testDate, -1);
  const studyDays = diffDays(lastStudyDay, startDate) >= 0
    ? rangeDays(startDate, lastStudyDay).filter((day) => !rest.has(day))
    : [];

  const empty: SchedulePlan = {
    tasks: [],
    studyDays,
    recapDate: null,
    totalMinutes: 0,
    droppedReps: 0,
    shortenedReps: 0,
    warnings,
  };

  if (topicIds.length === 0) {
    warnings.push('Pick at least one topic to build a plan.');
    return empty;
  }
  if (studyDays.length === 0) {
    warnings.push('No study days left before the test. Remove a rest day or move the test date.');
    return empty;
  }

  // Subjects ranked by how many topics they contribute.
  const subjectCounts = new Map<SubjectCode, number>();
  for (const id of topicIds) {
    const subject = getTopic(id)!.subject;
    subjectCounts.set(subject, (subjectCounts.get(subject) ?? 0) + 1);
  }
  const subjects = [...subjectCounts.entries()].sort((a, b) => b[1] - a[1]).map(([subject]) => subject);

  const tasks: PlannedTask[] = [];
  const priorityOf = new Map<PlannedTask, number>();
  const push = (task: Omit<PlannedTask, 'order'>, priority: number) => {
    const planned = { ...task, order: 0 };
    tasks.push(planned);
    priorityOf.set(planned, priority);
  };

  // Recap day.
  const recapDate = studyDays[studyDays.length - 1];
  const mainDays = studyDays.length >= 2 ? studyDays.slice(0, -1) : [];
  const perSubject = Math.floor(dailyMinutes / subjects.length / 5) * 5;
  if (subjects.length * 15 > dailyMinutes) {
    push(
      {
        date: recapDate,
        subject: subjects[0],
        topicId: null,
        kind: 'recap',
        intensity: 'warmup',
        minutes: Math.min(dailyMinutes, 30),
        title: 'Pre-test Recap: all topics',
      },
      0,
    );
  } else {
    subjects.forEach((subject, index) => {
      push(
        {
          date: recapDate,
          subject,
          topicId: null,
          kind: 'recap',
          intensity: 'warmup',
          minutes: Math.min(30, Math.max(15, perSubject)),
          title: taskTitle('recap', subject, null),
        },
        index,
      );
    });
  }

  if (mainDays.length === 0) {
    warnings.push('Only one study day before the test, so StudyFit planned a focused recap.');
    return finalise(tasks, priorityOf, studyDays, recapDate, 0, 0, warnings);
  }

  const M = mainDays.length;
  const capacity = new Array<number>(M).fill(dailyMinutes);

  // Reserve one full timed past paper per subject in the last stretch before the
  // test (not on the recap day), each on its own day where possible.
  if (M >= FULL_PAPER_MIN_DAYS && dailyMinutes >= FULL_PAPER_MINUTES) {
    const earliest = Math.floor(M / 2);
    const used = new Set<number>();
    const skipped: SubjectCode[] = [];
    subjects.forEach((subject, i) => {
      let index = -1;
      for (let d = M - 2 - i; d >= earliest && index < 0; d -= 1) if (!used.has(d) && capacity[d] >= FULL_PAPER_MINUTES) index = d;
      for (let d = M - 1; d >= earliest && index < 0; d -= 1) if (capacity[d] >= FULL_PAPER_MINUTES) index = d;
      if (index < 0) {
        skipped.push(subject);
        return;
      }
      used.add(index);
      capacity[index] -= FULL_PAPER_MINUTES;
      push(
        {
          date: mainDays[index],
          subject,
          topicId: null,
          kind: 'sim',
          intensity: 'match',
          minutes: FULL_PAPER_MINUTES,
          title: taskTitle('sim', subject, null),
        },
        -1 - i,
      );
    });
    if (skipped.length > 0) {
      warnings.push(`No room for a full past paper in ${skipped.map((code) => SUBJECTS[code].short).join(', ')}. Add a study day or more daily time.`);
    }
  } else if (M >= FULL_PAPER_MIN_DAYS) {
    warnings.push('Full past papers need 90 minutes in one sitting. Set daily study to at least 90 min to include them.');
  } else {
    warnings.push('Too few study days for a full timed past paper. Topical past-paper questions are planned instead.');
  }

  const ordered = prioritise(topicIds, mastery);
  const spreadWindow = Math.max(1, Math.ceil(M * 0.55));

  interface TopicState {
    id: string;
    subject: SubjectCode;
    priority: number;
    start: number;
    ladder: RepSpec[];
    scaled: number[];
    lastIndex: number;
  }

  const states: TopicState[] = ordered.map((id, priority) => {
    const ladder = repLadder(mastery[id]?.rag ?? null);
    const start = Math.min(M - 1, Math.floor((priority * spreadWindow) / ordered.length));
    const span = M - 1 - start;
    const lastRequired = Math.max(0, ...ladder.filter((rep) => !rep.optional).map((rep) => rep.offset));
    const scale = lastRequired > 0 ? Math.min(1, span / lastRequired) : 1;
    const scaled: number[] = [];
    ladder.forEach((rep, index) => {
      const ideal = rep.optional ? rep.offset : Math.round(rep.offset * scale);
      const prev = index > 0 ? scaled[index - 1] : -1;
      scaled.push(Math.max(index === 0 ? 0 : prev + 1, ideal));
    });
    return { id, subject: getTopic(id)!.subject, priority, start, ladder, scaled, lastIndex: -1 };
  });

  let dropped = 0;
  let droppedMinutes = 0;
  let shortened = 0;

  /** Nearest day with room, searching target → target+2, then target−1. */
  const findNear = (target: number, minIndex: number, minutes: number): number => {
    const hi = Math.min(M - 1, target + 2);
    for (let d = Math.max(target, minIndex); d <= hi; d += 1) if (capacity[d] >= minutes) return d;
    for (let d = Math.min(target - 1, hi); d >= Math.max(minIndex, target - 1); d -= 1) if (capacity[d] >= minutes) return d;
    return -1;
  };

  /** Any day with room: forward from the target, then backward. */
  const findAny = (target: number, minIndex: number, minutes: number): number => {
    for (let d = Math.max(target, minIndex); d < M; d += 1) if (capacity[d] >= minutes) return d;
    for (let d = Math.min(target - 1, M - 1); d >= minIndex; d -= 1) if (capacity[d] >= minutes) return d;
    return -1;
  };

  const placeRep = (state: TopicState, repIndex: number) => {
    const rep = state.ladder[repIndex];
    const rawTarget = state.start + state.scaled[repIndex];
    if (rep.optional && rawTarget > M - 1) return;
    const minIndex = Math.max(0, state.lastIndex);
    const target = Math.min(M - 1, Math.max(rawTarget, state.lastIndex + (repIndex > 0 ? 1 : 0)));
    // Keep reps close to their ideal spacing: a mini drill near the target beats
    // a full drill pushed days later (which would crowd out other topics).
    const sizes = rep.kind === 'drill' && rep.minutes > MINI_DRILL_MINUTES ? [rep.minutes, MINI_DRILL_MINUTES] : [rep.minutes];
    let minutes = rep.minutes;
    let day = -1;
    for (const finder of rep.optional ? [findNear] : [findNear, findAny]) {
      for (const size of sizes) {
        day = finder(target, minIndex, size);
        if (day >= 0) {
          minutes = size;
          break;
        }
      }
      if (day >= 0) break;
    }
    const wasShortened = day >= 0 && minutes < rep.minutes;
    if (day < 0) {
      if (!rep.optional) {
        dropped += 1;
        droppedMinutes += rep.minutes;
      }
      return;
    }
    if (wasShortened) shortened += 1;
    capacity[day] -= minutes;
    state.lastIndex = day;
    push(
      {
        date: mainDays[day],
        subject: state.subject,
        topicId: state.id,
        kind: rep.kind,
        intensity: rep.intensity,
        minutes,
        title: taskTitle(rep.kind, state.subject, state.id, wasShortened),
      },
      state.priority,
    );
  };

  const maxReps = Math.max(...states.map((state) => state.ladder.length));
  // Required reps first (all first touches, then all second reps, …), then optional extras.
  for (const optionalPass of [false, true]) {
    for (let r = 0; r < maxReps; r += 1) {
      for (const state of states) {
        const rep = state.ladder[r];
        if (rep && rep.optional === optionalPass) placeRep(state, r);
      }
    }
  }

  if (dropped > 0) {
    const extra = Math.max(15, Math.ceil(droppedMinutes / M / 5) * 5);
    warnings.push(
      `${dropped} rep${dropped === 1 ? '' : 's'} didn't fit. Add about ${extra} min/day or free up a rest day for full coverage.`,
    );
  }
  if (shortened > 0) {
    warnings.push(`${shortened} past-paper set${shortened === 1 ? ' was' : 's were'} shortened to a 25-minute mini set to fit your time.`);
  }

  return finalise(tasks, priorityOf, studyDays, recapDate, dropped, shortened, warnings);
}

function finalise(
  tasks: PlannedTask[],
  priorityOf: Map<PlannedTask, number>,
  studyDays: ISODate[],
  recapDate: ISODate | null,
  droppedReps: number,
  shortenedReps: number,
  warnings: string[],
): SchedulePlan {
  const byDay = new Map<ISODate, PlannedTask[]>();
  for (const task of tasks) {
    if (!byDay.has(task.date)) byDay.set(task.date, []);
    byDay.get(task.date)!.push(task);
  }
  const sorted: PlannedTask[] = [];
  for (const day of [...byDay.keys()].sort()) {
    const dayTasks = byDay.get(day)!;
    dayTasks.sort(
      (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (priorityOf.get(a) ?? 0) - (priorityOf.get(b) ?? 0),
    );
    dayTasks.forEach((task, index) => sorted.push({ ...task, order: index }));
  }
  return {
    tasks: sorted,
    studyDays,
    recapDate,
    totalMinutes: sorted.reduce((sum, task) => sum + task.minutes, 0),
    droppedReps,
    shortenedReps,
    warnings,
  };
}

/**
 * Re-plans the remaining days of a cycle test from `today`, keeping completed
 * work and discarding missed or future incomplete tasks.
 */
export function rebalancePlan(
  input: Omit<SchedulerInput, 'startDate'>,
  existing: CycleTestTask[],
  today: ISODate,
): { keep: CycleTestTask[]; removeIds: string[]; plan: SchedulePlan } {
  const keep = existing.filter((task) => task.completed);
  const removeIds = existing.filter((task) => !task.completed).map((task) => task.id);
  const plan = generateCycleTestPlan({ ...input, startDate: today });
  return { keep, removeIds, plan };
}

// ─────────────────────────────────────────────────────────────────────────────
// Topic review intervals (SM-2 inspired, graded by Red / Amber / Green)
// ─────────────────────────────────────────────────────────────────────────────

const RAG_QUALITY: Record<Rag, number> = { red: 1, amber: 3, green: 5 };

export function newMastery(topicId: string, subject: SubjectCode, rag: Rag = 'amber'): TopicMastery {
  return {
    topicId,
    subject,
    rag,
    errorCount: 0,
    errorTags: {},
    reviewCount: 0,
    ease: 2.3,
    intervalDays: 0,
    lastReviewedAt: null,
    nextReviewOn: null,
  };
}

export function applyReview(
  previous: TopicMastery,
  confidence: Rag,
  tags: MarkLossTag[],
  today: ISODate,
  nowIso: string,
): TopicMastery {
  const q = RAG_QUALITY[confidence];
  const ease = Math.min(2.8, Math.max(1.3, previous.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))));
  let interval: number;
  if (q < 3) interval = 1;
  else if (previous.reviewCount === 0 || previous.intervalDays === 0) interval = q === 5 ? 3 : 2;
  else interval = Math.round(previous.intervalDays * (q === 5 ? ease : Math.max(1.2, ease * 0.6)));
  interval = Math.min(60, Math.max(1, interval));

  const errorTags = { ...previous.errorTags };
  for (const tag of tags) errorTags[tag] = (errorTags[tag] ?? 0) + 1;

  return {
    ...previous,
    rag: confidence,
    ease: Math.round(ease * 100) / 100,
    intervalDays: interval,
    reviewCount: previous.reviewCount + 1,
    errorCount: previous.errorCount + tags.length,
    errorTags,
    lastReviewedAt: nowIso,
    nextReviewOn: addDays(today, interval),
  };
}

/** Manual override from the syllabus tracker: re-rate without counting a review. */
export function setRating(previous: TopicMastery, rag: Rag, today: ISODate): TopicMastery {
  const interval = rag === 'red' ? 1 : rag === 'amber' ? 3 : Math.max(7, previous.intervalDays);
  return { ...previous, rag, intervalDays: interval, nextReviewOn: addDays(today, interval) };
}

// ── Portion estimator ───────────────────────────────────────────────────────
// How much study a portion needs, worked out from the same rep ladders the
// planner schedules: every Red/Amber/Green topic needs its required reps, plus
// optional spaced reps, plus one full timed past paper per subject.

export type PortionCounts = Record<Rag | 'unrated', number>;

export interface PortionEstimate {
  counts: PortionCounts;
  topicCount: number;
  /** Required reps plus one full timed past paper per subject when the window allows. */
  essentialMinutes: number;
  /** Required + optional spaced reps (past papers and recall). */
  fullMinutes: number;
  /** Study days before the test, after rest days (the last one is the recap day). */
  studyDays: number;
  /** Days available for topic work (study days minus the recap day). */
  mainDays: number;
  perDayEssential: number;
  perDayFull: number;
  /** perDayFull rounded up to the planner's 15-minute steps, clamped to 30–240 (and at least 90 when full papers are planned). */
  suggestedDailyMinutes: number;
  /** Even 4 hours a day can't fit the comfortable plan. */
  overCapacity: boolean;
  /** Number of full timed past papers included (one per subject). */
  fullPapers: number;
}

const MIN_DAILY_MINUTES = 30;

function ladderMinutes(rag: Rag | null, includeOptional: boolean): number {
  return repLadder(rag)
    .filter((rep) => includeOptional || !rep.optional)
    .reduce((sum, rep) => sum + rep.minutes, 0);
}

/** Estimate from topic counts alone (used by the builder and the feature tour). */
export function estimateFromCounts(counts: PortionCounts, studyDays: number, subjectCount = 1): PortionEstimate {
  const topicCount = counts.red + counts.amber + counts.green + counts.unrated;
  const mainDays = Math.max(1, studyDays - 1);
  const fullPapers = topicCount > 0 && studyDays - 1 >= FULL_PAPER_MIN_DAYS ? Math.max(1, subjectCount) : 0;
  const paperMinutes = fullPapers * FULL_PAPER_MINUTES;
  const essentialMinutes =
    counts.red * ladderMinutes('red', false) +
    (counts.amber + counts.unrated) * ladderMinutes('amber', false) +
    counts.green * ladderMinutes('green', false) +
    paperMinutes;
  const fullMinutes =
    counts.red * ladderMinutes('red', true) +
    (counts.amber + counts.unrated) * ladderMinutes('amber', true) +
    counts.green * ladderMinutes('green', true) +
    paperMinutes;
  const perDayEssential = topicCount === 0 ? 0 : Math.ceil(essentialMinutes / mainDays);
  const perDayFull = topicCount === 0 ? 0 : Math.ceil(fullMinutes / mainDays);
  const rounded = Math.ceil(perDayFull / 15) * 15;
  // A full paper needs one 90-minute sitting, so never suggest less on days that include one.
  const floor = fullPapers > 0 ? FULL_PAPER_MINUTES : MIN_DAILY_MINUTES;
  return {
    counts,
    topicCount,
    essentialMinutes,
    fullMinutes,
    studyDays,
    mainDays,
    perDayEssential,
    perDayFull,
    suggestedDailyMinutes: topicCount === 0 ? MIN_DAILY_MINUTES : Math.min(MAX_DAILY_STUDY_MINUTES, Math.max(floor, rounded)),
    overCapacity: perDayFull > MAX_DAILY_STUDY_MINUTES,
    fullPapers,
  };
}

/** Estimate for real topics, using each topic's current Red/Amber/Green rating. */
export function estimatePortion(input: Omit<SchedulerInput, 'dailyMinutes'>): PortionEstimate {
  const rest = new Set(input.restDates);
  const lastStudyDay = addDays(input.testDate, -1);
  const studyDays =
    diffDays(lastStudyDay, input.startDate) >= 0 ? rangeDays(input.startDate, lastStudyDay).filter((day) => !rest.has(day)).length : 0;
  const counts: PortionCounts = { red: 0, amber: 0, green: 0, unrated: 0 };
  const subjects = new Set<SubjectCode>();
  for (const id of new Set(input.topicIds)) {
    const topic = getTopic(id);
    if (!topic) continue;
    subjects.add(topic.subject);
    const rag = input.mastery[id]?.rag;
    if (rag) counts[rag] += 1;
    else counts.unrated += 1;
  }
  return estimateFromCounts(counts, studyDays, subjects.size);
}
