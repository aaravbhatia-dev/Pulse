'use client';

import { useEffect } from 'react';

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

interface WakeLockNavigator {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
}

/** Keeps the screen awake while `enabled` (Zen focus), re-acquiring after tab switches. */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    const nav = navigator as Navigator & WakeLockNavigator;
    if (!enabled || !nav.wakeLock) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let disposed = false;

    const acquire = async () => {
      try {
        const lock = await nav.wakeLock!.request('screen');
        if (disposed) await lock.release();
        else sentinel = lock;
      } catch {
        // Denied (low battery, unsupported context): the timer still works.
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release().catch(() => undefined);
    };
  }, [enabled]);
}
