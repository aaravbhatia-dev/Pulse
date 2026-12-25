'use client';

import { useSyncExternalStore } from 'react';

/**
 * Wellness reminders: a glass of water every so often while the student is awake, and a
 * wind-down nudge before bedtime. They run on this device only (no server, no cost): a card
 * in the app while it is open, and a device notification when the app is in the background
 * and the student has allowed notifications.
 */

export type WaterInterval = 60 | 90 | 120;

export interface WellnessReminderPrefs {
  water: boolean;
  waterEvery: WaterInterval;
  /** Water reminders start at this time. */
  dayStart: string;
  sleep: boolean;
  /** Target bedtime (24 h, HH:MM). The wind-down nudge comes 30 minutes before it. */
  bedtime: string;
}

export const DEFAULT_WELLNESS_REMINDERS: WellnessReminderPrefs = { water: true, waterEvery: 90, dayStart: '08:00', sleep: true, bedtime: '22:30' };

export const WIND_DOWN_MINUTES = 30;
/** "Later" pushes a water reminder back by this much. */
export const SNOOZE_MINUTES = 20;

const PREFS_KEY = 'studyfit_wellness_reminders_v1';
const LOG_KEY = 'studyfit_wellness_reminder_log_v1';

export type ReminderKind = 'water' | 'winddown' | 'bedtime';

interface ReminderLog {
  /** Last time a water reminder was shown or a glass was logged. */
  lastWaterAt: number;
  /** Water reminders are held until this time (snooze). */
  snoozeUntil: number;
  /** Local date (YYYY-MM-DD) each sleep reminder was last shown. */
  winddownOn: string;
  bedtimeOn: string;
}

const EMPTY_LOG: ReminderLog = { lastWaterAt: 0, snoozeUntil: 0, winddownOn: '', bedtimeOn: '' };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<T>) } : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // not remembered on this device
  }
}

// ── Preferences store (shared by the settings card and the reminder runner) ──

let prefs: WellnessReminderPrefs | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => {
  if (prefs === null) prefs = read(PREFS_KEY, DEFAULT_WELLNESS_REMINDERS);
  return prefs;
};
const getServerSnapshot = () => DEFAULT_WELLNESS_REMINDERS;

export function useWellnessReminderPrefs(): [WellnessReminderPrefs, (patch: Partial<WellnessReminderPrefs>) => void] {
  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const update = (patch: Partial<WellnessReminderPrefs>) => {
    prefs = { ...getSnapshot(), ...patch };
    write(PREFS_KEY, prefs);
    listeners.forEach((l) => l());
  };
  return [value, update];
}

// ── Timing ───────────────────────────────────────────────────────────────────

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function localDate(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Bedtimes after midnight (e.g. 00:30) count as "late tonight", so the evening window still works. */
function bedtimeMinutes(p: WellnessReminderPrefs): number {
  const b = minutesOf(p.bedtime);
  return b < 12 * 60 ? b + 24 * 60 : b;
}

function nowMinutes(now: Date): number {
  const m = now.getHours() * 60 + now.getMinutes();
  // Small hours belong to the previous evening for bedtime maths.
  return m < 5 * 60 ? m + 24 * 60 : m;
}

/**
 * Which reminder, if any, is due now. Pure apart from reading the log, so it is easy to test.
 * Water: between dayStart and the wind-down, every `waterEvery` minutes, unless today's goal is met.
 * Wind-down: once a day, from 30 minutes before bedtime. Bedtime: once a day, from bedtime
 * until 5 am, only if the student is still in the app.
 */
export function dueReminder(p: WellnessReminderPrefs, log: ReminderLog, now: Date, opts: { hydrationDone: boolean }): ReminderKind | null {
  const t = nowMinutes(now);
  const bed = bedtimeMinutes(p);
  const today = localDate(new Date(now.getTime() - 5 * 3_600_000));

  if (p.sleep) {
    if (t >= bed && log.bedtimeOn !== today) return 'bedtime';
    if (t >= bed - WIND_DOWN_MINUTES && t < bed && log.winddownOn !== today) return 'winddown';
  }

  if (p.water && !opts.hydrationDone) {
    const start = minutesOf(p.dayStart);
    const end = p.sleep ? bed - WIND_DOWN_MINUTES : 22 * 60;
    const ms = now.getTime();
    if (t >= start && t < end && ms >= log.snoozeUntil && ms - log.lastWaterAt >= p.waterEvery * 60_000) return 'water';
  }
  return null;
}

export function readReminderLog(): ReminderLog {
  return read(LOG_KEY, EMPTY_LOG);
}

/** Records that a reminder was shown, so it doesn't repeat. */
export function markShown(kind: ReminderKind, now = new Date()): void {
  const log = readReminderLog();
  const today = localDate(new Date(now.getTime() - 5 * 3_600_000));
  if (kind === 'water') log.lastWaterAt = now.getTime();
  if (kind === 'winddown') log.winddownOn = today;
  if (kind === 'bedtime') log.bedtimeOn = today;
  write(LOG_KEY, log);
}

export function snoozeWater(now = new Date()): void {
  const log = readReminderLog();
  log.snoozeUntil = now.getTime() + SNOOZE_MINUTES * 60_000;
  write(LOG_KEY, log);
}

/** A glass logged by hand also resets the water timer. */
export function noteGlassLogged(now = new Date()): void {
  const log = readReminderLog();
  log.lastWaterAt = now.getTime();
  write(LOG_KEY, log);
}

// ── Copy ─────────────────────────────────────────────────────────────────────

export const REMINDER_COPY: Record<ReminderKind, { title: string; body: string }> = {
  water: { title: 'Time for a glass of water', body: 'Even mild dehydration dulls focus. Sip, then back to it.' },
  winddown: { title: 'Wind down in 30 minutes', body: 'Finish this bit, then screens off. Sleep is when today’s revision sticks.' },
  bedtime: { title: 'It’s past your bedtime', body: 'Teenagers need 8–10 hours. Rest now and tomorrow’s session will go further.' },
};

// ── Device notifications (local, no push server) ─────────────────────────────

export function deviceAlertsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
}

export function deviceAlertsAllowed(): boolean {
  return deviceAlertsSupported() && Notification.permission === 'granted';
}

export async function askForDeviceAlerts(): Promise<NotificationPermission | 'unsupported'> {
  if (!deviceAlertsSupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

export async function showDeviceAlert(kind: ReminderKind): Promise<boolean> {
  if (!deviceAlertsAllowed()) return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    const copy = REMINDER_COPY[kind];
    await registration.showNotification(copy.title, { body: copy.body, tag: `studyfit-${kind}`, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { link: kind === 'water' ? '/progress?view=wellness' : '/today' } });
    return true;
  } catch {
    return false;
  }
}
