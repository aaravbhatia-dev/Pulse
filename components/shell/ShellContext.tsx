'use client';

import { createContext, useContext } from 'react';

/** A one-stop spotlight for a new feature, shown the first time its screen opens. */
export interface SpotlightSpec {
  /** Remembered once seen, e.g. "training". */
  id: string;
  /** The element to highlight. */
  target: string;
  /** Six words at most. */
  title: string;
  /** Twelve words at most. */
  body: string;
}

export interface ShellApi {
  openSettings(): void;
  openCheckIn(): void;
  /** Runs the spotlight tour again (Settings → Help → Replay tour, What's new). */
  openTour(): void;
  /** Shows a feature spotlight unless it has been seen, a session is on, or the tour is running. */
  showSpotlight(spotlight: SpotlightSpec): void;
  /** Opens the Instagram Story share sheet for today's rings. */
  openShare(): void;
  /** The bell: notification center. */
  openNotifications(): void;
  /** The Add-to-Home-Screen primer. */
  openInstall(): void;
}

export const ShellContext = createContext<ShellApi>({
  openSettings: () => undefined,
  openCheckIn: () => undefined,
  openTour: () => undefined,
  showSpotlight: () => undefined,
  openShare: () => undefined,
  openNotifications: () => undefined,
  openInstall: () => undefined,
});

export function useShell(): ShellApi {
  return useContext(ShellContext);
}
