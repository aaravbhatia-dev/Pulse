import type { ActiveSession } from '../types';

export function elapsedMs(session: ActiveSession, nowMs: number = Date.now()): number {
  const running = session.status === 'running' && session.lastResumedAt != null ? nowMs - session.lastResumedAt : 0;
  return Math.max(0, session.accumulatedMs + running);
}

export function remainingMs(session: ActiveSession, nowMs: number = Date.now()): number {
  return Math.max(0, session.plannedMinutes * 60_000 - elapsedMs(session, nowMs));
}

export function progress(session: ActiveSession, nowMs: number = Date.now()): number {
  const total = session.plannedMinutes * 60_000;
  return total > 0 ? Math.min(1, elapsedMs(session, nowMs) / total) : 0;
}
