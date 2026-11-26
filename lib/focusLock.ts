import { STORAGE_KEYS } from './constants';

// ─────────────────────────────────────────────────────────────────────────────
// Focus Lock browser helpers.
// Fullscreen must be requested from inside a click/tap handler, so
// enterFocusFullscreen() is called synchronously from startSession().
// The screen wake lock is held by useWakeLock() in ZenFocus for every running timer.
// iPhone Safari has no element fullscreen, so there it quietly does nothing and
// leave detection plus the wake lock still apply.
// ─────────────────────────────────────────────────────────────────────────────

type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type FullscreenDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };

export function isFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

export function enterFocusFullscreen(): void {
  if (typeof document === 'undefined' || isFullscreen()) return;
  const element = document.documentElement as FullscreenElement;
  try {
    if (typeof element.requestFullscreen === 'function') {
      element.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
    } else {
      element.webkitRequestFullscreen?.();
    }
  } catch {
    // Blocked (iframe, permissions policy): Focus Lock keeps working without fullscreen.
  }
}

export function exitFocusFullscreen(): void {
  if (typeof document === 'undefined' || !isFullscreen()) return;
  const doc = document as FullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') doc.exitFullscreen().catch(() => undefined);
    else doc.webkitExitFullscreen?.();
  } catch {
    // Already exited.
  }
}

/**
 * Remembers when the student left a locked session, so a break still counts if the
 * browser discards the tab while they're in another app and reloads it on return.
 */
export function markLeftAt(timestamp: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.focusLeftAt, String(timestamp));
  } catch {
    // Storage unavailable: in-memory tracking still works while the tab stays alive.
  }
}

export function readLeftAt(): number | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.focusLeftAt);
    const value = raw == null ? NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function clearLeftAt(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.focusLeftAt);
  } catch {
    // Nothing to clear.
  }
}
