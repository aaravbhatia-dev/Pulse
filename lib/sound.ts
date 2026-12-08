// ─────────────────────────────────────────────────────────────────────────────
// Phase 8B: UI sounds. Short, quiet tones synthesised with the Web Audio API (no
// audio files to download). Off by default: StudyFit is used in libraries and
// classrooms. Separate from the ambient Focus soundboard.
// ─────────────────────────────────────────────────────────────────────────────

const SOUND_KEY = 'studyfit_ui_sounds';

export type UiSound = 'tap' | 'success' | 'notify';

export function soundsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SOUND_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setSoundsEnabled(on: boolean): void {
  try {
    window.localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    // Not persisted when storage is blocked.
  }
  if (on) playUiSound('tap', true);
}

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!context) context = new Ctor();
  if (context.state === 'suspended') void context.resume().catch(() => undefined);
  return context;
}

/** [frequency Hz, start s, duration s] notes per sound. */
const NOTES: Record<UiSound, [number, number, number][]> = {
  tap: [[880, 0, 0.05]],
  success: [
    [659.25, 0, 0.09],
    [987.77, 0.08, 0.16],
  ],
  notify: [
    [783.99, 0, 0.08],
    [1046.5, 0.1, 0.12],
  ],
};

export function playUiSound(kind: UiSound, force = false): void {
  if (!force && !soundsEnabled()) return;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && kind !== 'tap') return;
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const [freq, start, duration] of NOTES[kind]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(0.06, now + start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + duration + 0.02);
  }
}
