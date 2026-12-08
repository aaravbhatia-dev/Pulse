/** Per-device state for onboarding and feature discovery (tour, spotlights, what's new, primers). */
export const DISCOVERY_KEYS = {
  welcomeSeen: 'studyfit_welcome_seen_v1',
  tourSeen: 'studyfit_tour_seen_v2',
  spotlightsSeen: 'studyfit_spotlights_seen_v1',
  releaseSeen: 'studyfit_release_seen',
  checklistHidden: 'studyfit_checklist_hidden_v1',
  installPrimerDismissed: 'studyfit_install_primer_dismissed_v1',
  tipsSeen: 'studyfit_tips_seen_v1',
  tipsShownOn: 'studyfit_tips_shown_on_v1',
  visits: 'studyfit_visits_v1',
  questionSetDone: 'studyfit_qset_done_v1',
  remindersSeen: 'studyfit_reminders_seen_v1',
} as const;

export function readKey(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeKey(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked (private mode): discovery state simply isn't remembered.
  }
}

export function readJsonKey<T>(key: string, fallback: T): T {
  const raw = readKey(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Counts app visits (once per page load). Used by tips that wait for a second visit. */
let visitCounted = false;
export function countVisit(): number {
  const visits = Number(readKey(DISCOVERY_KEYS.visits) ?? '0') || 0;
  if (visitCounted) return visits;
  visitCounted = true;
  writeKey(DISCOVERY_KEYS.visits, String(visits + 1));
  return visits + 1;
}

export function visitCount(): number {
  return Number(readKey(DISCOVERY_KEYS.visits) ?? '0') || 0;
}
