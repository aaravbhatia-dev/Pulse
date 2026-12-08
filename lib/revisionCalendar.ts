import { addDays } from './dates';
import type { RedoEntry } from './qbank/redo';
import { SUBJECTS, topicLabel } from './syllabus';
import type { CycleTest, CycleTestTask, ExamPaper, ISODate, SubjectCode, TopicMastery } from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Phase 8F: one revision calendar for every due date that used to live on separate
// screens: exams, cycle tests and their tasks, spaced topic reviews, flashcards due
// and the Redo list. Anything overdue is pulled onto today.
// ─────────────────────────────────────────────────────────────────────────────

export type AgendaKind = 'exam' | 'cycle' | 'task' | 'review' | 'flashcards' | 'redo';

export interface AgendaItem {
  id: string;
  kind: AgendaKind;
  title: string;
  detail: string | null;
  subject: SubjectCode | null;
  done: boolean;
  href: string;
}

export const AGENDA_COLORS: Record<AgendaKind, string> = {
  exam: '#FF5A36',
  cycle: '#FF5A36',
  task: '#3B82F6',
  review: '#10B981',
  flashcards: '#8B5CF6',
  redo: '#F59E0B',
};

export interface AgendaInput {
  today: ISODate;
  days: number;
  exams: readonly ExamPaper[];
  cycleTests: readonly CycleTest[];
  tasks: readonly CycleTestTask[];
  mastery: Readonly<Record<string, TopicMastery>>;
  /** Due date per flashcard (only cards in the student's decks). */
  flashcardDue: readonly ISODate[];
  redo: readonly RedoEntry[];
}

function clampToToday(date: ISODate, today: ISODate): ISODate {
  return date < today ? today : date;
}

export function buildAgenda(input: AgendaInput): Map<ISODate, AgendaItem[]> {
  const { today, days } = input;
  const last = addDays(today, days - 1);
  const agenda = new Map<ISODate, AgendaItem[]>();
  for (let i = 0; i < days; i += 1) agenda.set(addDays(today, i), []);
  const push = (date: ISODate, item: AgendaItem) => {
    if (date < today || date > last) return;
    agenda.get(date)?.push(item);
  };

  for (const exam of input.exams) {
    push(exam.date, {
      id: `exam:${exam.id}`,
      kind: 'exam',
      title: `${SUBJECTS[exam.subject]?.short ?? exam.subject} ${exam.paperName}`,
      detail: `${exam.paperCode} · ${exam.session === 'AM' ? 'Morning' : 'Afternoon'}`,
      subject: exam.subject,
      done: false,
      href: '/plan?tab=exams',
    });
  }

  for (const test of input.cycleTests) {
    push(test.testDate, { id: `cycle:${test.id}`, kind: 'cycle', title: test.name, detail: 'Cycle test', subject: test.subjects[0] ?? null, done: false, href: '/plan?tab=cycle' });
  }

  for (const task of input.tasks) {
    if (task.completed && task.date < today) continue;
    push(task.completed ? task.date : clampToToday(task.date, today), {
      id: `task:${task.id}`,
      kind: 'task',
      title: task.title,
      detail: `${task.minutes} min${task.date < today && !task.completed ? ' · overdue' : ''}`,
      subject: task.subject,
      done: task.completed,
      href: '/today',
    });
  }

  for (const m of Object.values(input.mastery)) {
    if (!m.nextReviewOn) continue;
    push(clampToToday(m.nextReviewOn, today), {
      id: `review:${m.topicId}`,
      kind: 'review',
      title: `Review ${topicLabel(m.topicId)}`,
      detail: m.nextReviewOn < today ? 'Overdue' : 'Spaced review',
      subject: m.subject,
      done: false,
      href: `/training?subject=${m.subject}`,
    });
  }

  const cardsByDay = new Map<ISODate, number>();
  for (const due of input.flashcardDue) {
    const day = clampToToday(due, today);
    cardsByDay.set(day, (cardsByDay.get(day) ?? 0) + 1);
  }
  for (const [day, count] of cardsByDay) {
    push(day, { id: `cards:${day}`, kind: 'flashcards', title: `${count} flashcard${count === 1 ? '' : 's'} due`, detail: null, subject: null, done: false, href: '/training?sheet=cards' });
  }

  const redoByDay = new Map<ISODate, number>();
  for (const entry of input.redo) {
    const day = clampToToday(entry.dueAt.slice(0, 10), today);
    redoByDay.set(day, (redoByDay.get(day) ?? 0) + 1);
  }
  for (const [day, count] of redoByDay) {
    push(day, { id: `redo:${day}`, kind: 'redo', title: `${count} question${count === 1 ? '' : 's'} to redo`, detail: 'Redo list', subject: null, done: false, href: '/training' });
  }

  const order: AgendaKind[] = ['exam', 'cycle', 'task', 'review', 'redo', 'flashcards'];
  for (const list of agenda.values()) list.sort((a, b) => Number(a.done) - Number(b.done) || order.indexOf(a.kind) - order.indexOf(b.kind));
  return agenda;
}
