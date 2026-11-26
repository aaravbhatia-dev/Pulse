'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useAmbientSound, type AmbientSound } from '@/hooks/useAmbientSound';

const AmbientContext = createContext<AmbientSound | null>(null);

/** One audio graph for the whole app, so sound keeps playing from Train into Zen Focus. */
export function AmbientProvider({ children }: { children: ReactNode }) {
  const ambient = useAmbientSound();
  return <AmbientContext.Provider value={ambient}>{children}</AmbientContext.Provider>;
}

export function useAmbient(): AmbientSound {
  const context = useContext(AmbientContext);
  if (!context) throw new Error('useAmbient must be used inside <AmbientProvider>');
  return context;
}
