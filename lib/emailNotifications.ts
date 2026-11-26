import { uuid } from './id';
import type { DataMode, ISODate } from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Email notification event hooks.
//
// The app calls the typed trigger functions below at the moment each event
// happens. Today they log one structured envelope per event to the console.
// No email is sent yet.
//
// Wiring up a Gmail sender later:
//   1. Gmail API credentials must stay on the server. Add a route handler such as
//      app/api/notify/route.ts that receives a NotificationEnvelope, checks the
//      caller's Supabase session, and sends the email with the Gmail API.
//   2. Register a sender once on the client, e.g. in AppShell:
//        setNotificationSender((envelope) =>
//          fetch('/api/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(envelope) }).then(() => undefined),
//        );
//   3. Nothing else changes: every trigger already passes a complete payload.
//
// This module has no browser-only imports, so route handlers can import the same
// types and builders when the sender moves server-side.
// ─────────────────────────────────────────────────────────────────────────────

export type NotificationEvent = 'all_rings_closed' | 'cycle_test_reminder' | 'squad_invite';

export interface NotificationRecipient {
  userId: string;
  /** Null in demo mode or when the auth session has no email. */
  email: string | null;
  displayName: string;
}

export interface AllRingsClosedPayload {
  recipient: NotificationRecipient;
  date: ISODate;
  focusMinutes: number;
  focusGoal: number;
  syllabusReps: number;
  syllabusGoal: number;
  wellnessScore: number;
  xpToday: number;
  weeklyXp: number;
  streak: number;
  balanceMultiplier: number;
}

export interface CycleTestReminderPayload {
  recipient: NotificationRecipient;
  test: { id: string; name: string; testDate: ISODate; topicCount: number };
  /** Calendar days until the test (1 = tomorrow). */
  daysLeft: number;
  tasksRemaining: number;
  minutesRemaining: number;
}

export interface SquadInvitePayload {
  inviter: NotificationRecipient;
  squad: { id: string; name: string; inviteCode: string };
  /** How the invite left the app. */
  channel: 'share_sheet' | 'clipboard';
  /** Filled in once invites are emailed directly; null for share-sheet/clipboard invites. */
  inviteeEmail: string | null;
}

export interface NotificationPayloads {
  all_rings_closed: AllRingsClosedPayload;
  cycle_test_reminder: CycleTestReminderPayload;
  squad_invite: SquadInvitePayload;
}

export interface NotificationEnvelope<E extends NotificationEvent = NotificationEvent> {
  id: string;
  event: E;
  createdAt: string;
  mode: DataMode;
  /** Suggested subject line for the eventual email. */
  subject: string;
  payload: NotificationPayloads[E];
}

export type NotificationSender = (envelope: NotificationEnvelope) => Promise<void> | void;

let sender: NotificationSender | null = null;

/** Registers (or clears) the transport that will deliver envelopes, e.g. a POST to /api/notify. */
export function setNotificationSender(next: NotificationSender | null): void {
  sender = next;
}

function dispatch<E extends NotificationEvent>(event: E, mode: DataMode, subject: string, payload: NotificationPayloads[E]): NotificationEnvelope<E> {
  const envelope: NotificationEnvelope<E> = {
    id: uuid(),
    event,
    createdAt: new Date().toISOString(),
    mode,
    subject,
    payload,
  };
  console.info(`[StudyFit notify] ${event}`, envelope);
  if (sender) {
    Promise.resolve()
      .then(() => sender?.(envelope as NotificationEnvelope))
      .catch((error: unknown) => console.warn(`[StudyFit notify] ${event} failed to send`, error));
  }
  return envelope;
}

/** All three rings closed for the day (fires once per calendar date). */
export function onAllRingsClosed(payload: AllRingsClosedPayload, mode: DataMode): NotificationEnvelope<'all_rings_closed'> {
  return dispatch('all_rings_closed', mode, `All 3 rings closed, ${payload.recipient.displayName.split(' ')[0] || 'champ'}!`, payload);
}

/** A Cycle Test is close (fires at most once per test per day). */
export function onCycleTestReminder(payload: CycleTestReminderPayload, mode: DataMode): NotificationEnvelope<'cycle_test_reminder'> {
  const when = payload.daysLeft <= 1 ? 'tomorrow' : `in ${payload.daysLeft} days`;
  return dispatch('cycle_test_reminder', mode, `${payload.test.name} is ${when}`, payload);
}

/** The student shared a squad invite code. */
export function onSquadInvite(payload: SquadInvitePayload, mode: DataMode): NotificationEnvelope<'squad_invite'> {
  return dispatch('squad_invite', mode, `${payload.inviter.displayName} invited you to the "${payload.squad.name}" squad on StudyFit`, payload);
}
