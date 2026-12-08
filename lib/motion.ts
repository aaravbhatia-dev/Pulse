import { playUiSound } from './sound';
import type { Transition } from 'framer-motion';

/**
 * Motion tokens (master prompt → Motion System). Quick, quiet, never blocking input.
 * Use these instead of ad-hoc durations and springs so the whole app moves as one.
 */
export const DURATION = {
  instant: 0.1,
  fast: 0.16,
  base: 0.24,
  slow: 0.36,
  celebrate: 1.0,
} as const;

export const EASE_STANDARD = [0.2, 0, 0, 1] as const;
export const EASE_EXIT = [0.4, 0, 1, 1] as const;

export const SPRING = {
  /** Presses, toggles, chips. */
  snappy: { type: 'spring', stiffness: 500, damping: 34 },
  /** Sheets, layout changes. */
  smooth: { type: 'spring', stiffness: 300, damping: 30 },
  /** Rings and numbers. */
  gentle: { type: 'spring', stiffness: 180, damping: 24 },
} satisfies Record<string, Transition>;

/** Scale for press feedback on cards and buttons. */
export const PRESS_SCALE = 0.97;

/** Stagger for list entrances: 30 ms per item, capped so long lists don't drag. */
export function staggerDelay(index: number): number {
  return Math.min(index, 8) * 0.03;
}

const HAPTICS_KEY = 'studyfit_haptics';

export function hapticsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = window.localStorage.getItem(HAPTICS_KEY);
    if (stored) return stored === 'on';
  } catch {
    // Storage unavailable: fall back to the device default below.
  }
  // On by default on touch devices, off on desktop.
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

export function setHapticsEnabled(on: boolean): void {
  try {
    window.localStorage.setItem(HAPTICS_KEY, on ? 'on' : 'off');
  } catch {
    // Not persisted when storage is blocked.
  }
}

/** A light tap (confirmations) or a success pattern (milestones), where supported. */
export function haptic(kind: 'light' | 'success' = 'light'): void {
  playUiSound(kind === 'success' ? 'success' : 'tap');
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function' || !hapticsEnabled()) return;
  navigator.vibrate(kind === 'success' ? [12, 40, 12] : 10);
}
