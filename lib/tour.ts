import { DISCOVERY_KEYS, readJsonKey, readKey, writeKey } from './discovery';
import type { UiState } from './types';

/**
 * The spotlight tour (runs once, straight after setup) and one-stop feature spotlights
 * (the first time a new feature's screen opens). Seen-state lives on the device and,
 * when signed in, in profiles.ui_state so it follows the student to other devices.
 */
export interface TourStop {
  id: string;
  /** The real element to highlight. Several may match (dock and sidebar): the visible one is used. */
  target: string;
  /** The tab the element lives on. The tour switches tabs for real as it moves. */
  route?: string;
  /** Six words at most. */
  title: string;
  /** Twelve words at most. */
  body: string;
}

export const TOUR: readonly TourStop[] = [
  { id: 'rings', route: '/today', target: '[data-tour="rings"]', title: 'Your three rings', body: 'Focus, syllabus and wellness. Close all three every day.' },
  { id: 'upnext', route: '/today', target: '[data-tour="upnext-start"]', title: 'Up Next', body: 'Your next session, picked for you. Start it when you’re ready.' },
  { id: 'training', route: '/training', target: '[data-tour="nav-training"]', title: 'Training', body: 'Warm-Up, Drill or a full Match Sim, with exam-style questions.' },
  { id: 'progress', route: '/progress', target: '[data-tour="nav-progress"]', title: 'Progress', body: 'Your weak topics, results and personal records.' },
  { id: 'squads', route: '/squads', target: '[data-tour="nav-squads"]', title: 'Squads', body: 'Study with friends and cheer each other on.' },
];

export function tourSeen(ui: UiState | undefined): boolean {
  return Boolean(ui?.tourSeenAt) || readKey(DISCOVERY_KEYS.tourSeen) !== null;
}

export function rememberTour(at: string): void {
  writeKey(DISCOVERY_KEYS.tourSeen, at);
}

export function spotlightSeen(id: string, ui: UiState | undefined): boolean {
  return Boolean(ui?.spotlights?.includes(id)) || readJsonKey<string[]>(DISCOVERY_KEYS.spotlightsSeen, []).includes(id);
}

export function rememberSpotlight(id: string): void {
  const seen = readJsonKey<string[]>(DISCOVERY_KEYS.spotlightsSeen, []);
  if (!seen.includes(id)) writeKey(DISCOVERY_KEYS.spotlightsSeen, JSON.stringify([...seen, id].slice(-40)));
}
