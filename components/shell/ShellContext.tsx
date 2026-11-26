'use client';

import { createContext, useContext } from 'react';

export interface ShellApi {
  openSettings(): void;
  openCheckIn(): void;
  /** Replays the interactive StudyFit Feature Tour. */
  openTour(): void;
  /** Opens the Instagram Story share sheet for today's rings. */
  openShare(): void;
}

export const ShellContext = createContext<ShellApi>({
  openSettings: () => undefined,
  openCheckIn: () => undefined,
  openTour: () => undefined,
  openShare: () => undefined,
});

export function useShell(): ShellApi {
  return useContext(ShellContext);
}
