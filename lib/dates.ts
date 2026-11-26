import { SERIES_META, SESSION_TIMES } from './constants';
import type { ExamPaper, ExamSeries, ISODate } from './types';

// All helpers work on local calendar days, so a session at 23:50 counts for
// "today" in the student's own timezone.

const pad = (value: number) => String(value).padStart(2, '0');

export function toISODate(date: Date): ISODate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const [y, m, d] = iso.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + days));
}

/** Whole calendar days from `b` to `a` (a − b). DST-safe. */
export function diffDays(a: ISODate, b: ISODate): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86_400_000);
}

/** Monday of the ISO week containing `iso`. */
export function startOfWeek(iso: ISODate): ISODate {
  const day = parseISODate(iso).getDay(); // 0 = Sunday
  const offset = day === 0 ? 6 : day - 1;
  return addDays(iso, -offset);
}

export function rangeDays(start: ISODate, end: ISODate): ISODate[] {
  const days: ISODate[] = [];
  const count = diffDays(end, start);
  for (let i = 0; i <= count; i += 1) days.push(addDays(start, i));
  return days;
}

export function weekdayIndex(iso: ISODate): number {
  return parseISODate(iso).getDay();
}

export function isWeekend(iso: ISODate): boolean {
  const day = weekdayIndex(iso);
  return day === 0 || day === 6;
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatWeekday(iso: ISODate): string {
  return WEEKDAYS_SHORT[weekdayIndex(iso)];
}

export function formatDayMonth(iso: ISODate): string {
  const date = parseISODate(iso);
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

export function formatLongDate(iso: ISODate): string {
  const date = parseISODate(iso);
  return `${WEEKDAYS_SHORT[date.getDay()]} ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatRelativeDay(iso: ISODate, today: ISODate): string {
  const delta = diffDays(iso, today);
  if (delta === 0) return 'Today';
  if (delta === 1) return 'Tomorrow';
  if (delta === -1) return 'Yesterday';
  if (delta > 1 && delta < 7) return formatWeekday(iso);
  return formatDayMonth(iso);
}

export function formatClock(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function timeAgo(isoTimestamp: string, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(isoTimestamp).getTime()) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDayMonth(toISODate(new Date(isoTimestamp)));
}

export function greeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 5) return 'Late night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Local start time of an exam paper (AM 09:00 / PM 13:30). */
export function examStart(paper: Pick<ExamPaper, 'date' | 'session'>): Date {
  const date = parseISODate(paper.date);
  const time = SESSION_TIMES[paper.session];
  date.setHours(time.hour, time.minute, 0, 0);
  return date;
}

/** Midnight at the start of a cycle test day (tests are treated as all-day). */
export function dayStart(iso: ISODate): Date {
  return parseISODate(iso);
}

export interface CountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  past: boolean;
}

export function countdownParts(target: Date, now: Date): CountdownParts {
  const totalMs = target.getTime() - now.getTime();
  const abs = Math.max(0, totalMs);
  return {
    totalMs,
    days: Math.floor(abs / 86_400_000),
    hours: Math.floor((abs % 86_400_000) / 3_600_000),
    minutes: Math.floor((abs % 3_600_000) / 60_000),
    seconds: Math.floor((abs % 60_000) / 1000),
    past: totalMs <= 0,
  };
}

export function formatCountdownShort(parts: CountdownParts): string {
  if (parts.past) return 'Now';
  if (parts.days > 0) return `${parts.days}d ${pad(parts.hours)}h ${pad(parts.minutes)}m`;
  if (parts.hours > 0) return `${parts.hours}h ${pad(parts.minutes)}m ${pad(parts.seconds)}s`;
  return `${parts.minutes}m ${pad(parts.seconds)}s`;
}

export function formatTimer(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/** The next calendar year in which `series` has not finished yet. */
export function nextSeriesYear(series: ExamSeries, today: ISODate = todayISO()): number {
  const year = Number(today.slice(0, 4));
  const [endMonth, endDay] = SERIES_META[series].end;
  const end = `${year}-${pad(endMonth)}-${pad(endDay)}`;
  return diffDays(end, today) >= 0 ? year : year + 1;
}

/** Exam series with this year or later are always offered in pickers. */
const LAST_OFFERED_SERIES_YEAR = 2029;

/** Whether the series in `year` has not finished yet. */
export function isSeriesOpen(series: ExamSeries, year: number, today: ISODate = todayISO()): boolean {
  return diffDays(seriesWindow(series, year).end, today) >= 0;
}

/** Years offered in exam-series pickers: from the next open series through 2029 (and at least three years). */
export function seriesYearOptions(today: ISODate = todayISO()): number[] {
  const first = Math.min(...(Object.keys(SERIES_META) as ExamSeries[]).map((series) => nextSeriesYear(series, today)));
  const last = Math.max(LAST_OFFERED_SERIES_YEAR, first + 2);
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** The first open series in `year`, preferring `preferred` when it is still open. */
export function openSeriesIn(year: number, preferred: ExamSeries, today: ISODate = todayISO()): ExamSeries | null {
  if (isSeriesOpen(preferred, year, today)) return preferred;
  return (Object.keys(SERIES_META) as ExamSeries[]).find((series) => isSeriesOpen(series, year, today)) ?? null;
}

export function seriesWindow(series: ExamSeries, year: number): { start: ISODate; end: ISODate } {
  const [sm, sd] = SERIES_META[series].start;
  const [em, ed] = SERIES_META[series].end;
  return { start: `${year}-${pad(sm)}-${pad(sd)}`, end: `${year}-${pad(em)}-${pad(ed)}` };
}

export function seriesLabel(series: ExamSeries, year: number): string {
  return `${SERIES_META[series].label} ${year}`;
}
