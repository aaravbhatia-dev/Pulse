'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Check, Lock, Maximize2, Pause, Play, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SubjectBadge } from '@/components/ui/SubjectBadge';
import { useNow } from '@/hooks/useNow';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { playAlert, playChime } from '@/hooks/useAmbientSound';
import { useWakeLock } from '@/hooks/useWakeLock';
import { FOCUS_LOCK_GRACE_MS, MODES, XP_FOCUS_LOCK_BONUS } from '@/lib/constants';
import { clearLeftAt, enterFocusFullscreen, isFullscreen, markLeftAt, readLeftAt } from '@/lib/focusLock';
import { formatTimer } from '@/lib/dates';
import { elapsedMs, remainingMs } from '@/lib/state/session-math';
import { useStudyFit } from '@/lib/state/studyfit-store';
import type { Intensity } from '@/lib/types';
import { useAmbient } from './AmbientProvider';
import { FlashcardPlayer } from '@/components/flashcards/FlashcardPlayer';
import { QuestionPlayer } from '@/components/questions/QuestionPlayer';
import { HoldToUnlock } from './HoldToUnlock';
import { SoundToggles, VolumeControl } from './Soundboard';

/** What the student should be doing during this session, shown under the timer. */
function sessionInstruction(title: string, intensity: Intensity): string {
  if (/^Learn:/.test(title)) return 'First pass: read the topic and make short notes, then close the book and blurt everything you remember.';
  if (/^Pre-test Recap/.test(title)) return 'Light recap: skim your notes and formula sheet and blurt the key facts. No new topics today.';
  return MODES[intensity].detail;
}

/** Full-screen, distraction-free takeover with a breathing countdown ring. */
export function ZenFocus() {
  const { active, actions } = useStudyFit();
  const ambient = useAmbient();
  const desktop = useIsDesktop();
  const now = useNow(250);
  const [confirmExit, setConfirmExit] = useState(false);
  const [broken, setBroken] = useState<{ seconds: number; count: number } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const originalTitle = useRef<string | null>(null);
  const finishing = useRef(false);

  const running = active?.status === 'running';
  const locked = Boolean(active?.focusLock);
  const questionMode = active?.content?.kind === 'questions' || active?.content?.kind === 'flashcards';
  useWakeLock(Boolean(running));

  // Focus Lock leave detection. Declared before auto-complete so a break that happened
  // while the clock ran out is counted before the session is finished.
  useEffect(() => {
    if (!locked || !running) return;
    let leftAt: number | null = readLeftAt(); // survives the tab being discarded while away

    const leave = () => {
      if (leftAt != null) return;
      leftAt = Date.now();
      markLeftAt(leftAt);
    };
    const back = () => {
      if (leftAt == null || document.visibilityState !== 'visible' || !document.hasFocus()) return;
      const away = Date.now() - leftAt;
      leftAt = null;
      clearLeftAt();
      if (away < FOCUS_LOCK_GRACE_MS) return;
      playAlert();
      navigator.vibrate?.([60, 40, 60]);
      actions.recordDistraction(away);
      setBroken((previous) => ({ seconds: Math.max(1, Math.round(away / 1000)), count: (previous?.count ?? 0) + 1 }));
    };
    const onVisibility = () => (document.visibilityState === 'hidden' ? leave() : back());

    if (leftAt != null) back();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', leave);
    window.addEventListener('focus', back);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', leave);
      window.removeEventListener('focus', back);
      window.removeEventListener('pagehide', leave);
    };
  }, [locked, running, actions]);

  useEffect(() => {
    if (!active) {
      clearLeftAt();
      setBroken(null);
    }
  }, [active]);

  useEffect(() => {
    const sync = () => setFullscreen(isFullscreen());
    sync();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);

  const fullscreenSupported =
    typeof document !== 'undefined' &&
    (typeof document.documentElement.requestFullscreen === 'function' ||
      typeof (document.documentElement as HTMLElement & { webkitRequestFullscreen?: unknown }).webkitRequestFullscreen === 'function');

  const nowMs = now.getTime();
  const remaining = active ? remainingMs(active, nowMs) : 0;
  const total = active ? active.plannedMinutes * 60_000 : 1;
  const progress = active ? Math.min(1, elapsedMs(active, nowMs) / total) : 0;
  const secondsLeft = Math.ceil(remaining / 1000);

  // Auto-complete when the clock hits zero (also catches up after the tab sleeps).
  useEffect(() => {
    if (!active) {
      finishing.current = false;
      return;
    }
    // Question sets don't end mid-question: the timer stops counting and the student finishes the set.
    if (running && remaining <= 0 && !finishing.current && !questionMode) {
      finishing.current = true;
      playChime();
      ambient.stop();
      if ('vibrate' in navigator) navigator.vibrate?.([120, 60, 120]);
      actions.finishSession();
    }
  }, [active, running, remaining, actions, ambient, questionMode]);

  // Live countdown in the tab title.
  useEffect(() => {
    if (active) {
      if (originalTitle.current == null) originalTitle.current = document.title;
      document.title = `${formatTimer(secondsLeft * 1000)} · ${MODES[active.intensity].label}${active.status === 'paused' ? ' (paused)' : ''}`;
    } else if (originalTitle.current != null) {
      document.title = originalTitle.current;
      originalTitle.current = null;
    }
  }, [active, secondsLeft]);

  useEffect(() => setConfirmExit(false), [active?.startedAt]);

  useEffect(() => {
    if (!confirmExit) return;
    const id = window.setTimeout(() => setConfirmExit(false), 3500);
    return () => window.clearTimeout(id);
  }, [confirmExit]);

  const size = desktop ? 380 : 300;
  const stroke = desktop ? 14 : 12;
  const r = size / 2 - stroke;
  const c = 2 * Math.PI * r;

  const finishEarly = () => {
    ambient.stop();
    actions.finishSession();
  };

  return (
    <AnimatePresence>
      {active ? (
        <motion.div
          key="zen"
          className="fixed inset-0 z-[70] flex flex-col bg-canvas"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          role="dialog"
          aria-modal="true"
          aria-label="Focus session"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{ background: 'radial-gradient(60% 50% at 50% 42%, rgba(255,90,54,0.10), transparent 70%)' }}
          />
          <header className="relative flex items-center justify-between gap-3 px-5 pt-[max(env(safe-area-inset-top),1rem)] sm:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <span className="whitespace-nowrap rounded-full bg-brand/15 px-2.5 py-1 text-[12px] font-semibold text-brand">
                {MODES[active.intensity].label}
              </span>
              <SubjectBadge subject={active.subject} />
            </div>
            {locked ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {fullscreenSupported && !fullscreen ? (
                  <Button variant="ghost" size="sm" icon={Maximize2} onClick={enterFocusFullscreen} aria-label="Return to fullscreen">
                    <span className="hidden sm:inline">Fullscreen</span>
                  </Button>
                ) : null}
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-hairline bg-fill px-2.5 py-1 text-[12px] font-semibold text-ink"
                  title="Leaving StudyFit while locked breaks Focus Lock and forfeits the bonus."
                >
                  <Lock className="size-3.5 text-brand" strokeWidth={2.4} aria-hidden />
                  <span className="sr-only sm:not-sr-only">Focus Lock</span>
                  <span className={active.distractionCount > 0 ? 'text-red-500 dark:text-red-400' : 'text-mastery'}>
                    {active.distractionCount > 0 ? `Broken ${active.distractionCount}×` : `+${XP_FOCUS_LOCK_BONUS} XP`}
                  </span>
                </span>
              </div>
            ) : (
              <Button
                variant={confirmExit ? 'danger' : 'ghost'}
                size="sm"
                icon={X}
                onClick={() => {
                  if (confirmExit) {
                    ambient.stop();
                    actions.cancelSession();
                  } else {
                    setConfirmExit(true);
                  }
                }}
              >
                {confirmExit ? 'Discard session?' : 'Exit'}
              </Button>
            )}
          </header>

          {questionMode && active.content ? (
            <main className="relative flex min-h-0 flex-1 flex-col">
              <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-5 pt-3 sm:px-8">
                <span className="text-[22px] font-semibold tabular-nums tracking-[-0.02em] text-ink">{formatTimer(Math.max(0, remaining))}</span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-faint">
                  {remaining > 0 ? `${active.content.label ?? 'Questions'} · ${active.plannedMinutes} min` : 'Time’s up. Finish the set when you’re ready.'}
                </span>
                {running ? (
                  <Button variant="secondary" size="sm" icon={Pause} onClick={actions.pauseSession}>
                    Pause
                  </Button>
                ) : (
                  <Button variant="brand" size="sm" icon={Play} onClick={actions.resumeSession}>
                    Resume
                  </Button>
                )}
              </div>
              <div className="mx-auto mt-2 w-full max-w-3xl px-5 sm:px-8" aria-hidden>
                <div className="h-1 overflow-hidden rounded-full bg-brand/15">
                  <div className="h-1 rounded-full bg-brand transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 sm:px-8">
                <div className="mx-auto w-full max-w-3xl">
                  {active.content.kind === 'questions' ? (
                    <QuestionPlayer setId={active.content.setId} onFinish={finishEarly} />
                  ) : (
                    <FlashcardPlayer deckKey={active.content.deckKey} mode={active.content.mode} onFinish={finishEarly} />
                  )}
                </div>
              </div>
              {locked ? (
                <div className="flex justify-center pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2">
                  <HoldToUnlock onUnlock={actions.unlockFocusLock} />
                </div>
              ) : null}
            </main>
          ) : (
          <main className="relative flex flex-1 flex-col items-center justify-center px-6">
            <div className="relative grid place-items-center" style={{ width: size, height: size }}>
              <div
                aria-hidden
                className={running ? 'absolute inset-6 rounded-full animate-breathe' : 'absolute inset-6 rounded-full opacity-40'}
                style={{ background: 'radial-gradient(circle, rgba(255,90,54,0.22), rgba(255,90,54,0) 68%)' }}
              />
              <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
                <defs>
                  <linearGradient id="zen-ring" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FF8A65" />
                    <stop offset="100%" stopColor="#FF5A36" />
                  </linearGradient>
                </defs>
                <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#FF5A36" strokeOpacity={0.14} strokeWidth={stroke} />
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke="url(#zen-ring)"
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={c * progress}
                  style={{ transition: 'stroke-dashoffset 300ms linear' }}
                />
              </svg>
              <motion.div
                className="relative text-center"
                animate={running ? { scale: [1, 1.015, 1] } : { scale: 1 }}
                transition={running ? { duration: 8, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }}
              >
                <p className="type-score text-[84px] text-ink sm:text-[112px]" aria-live="off">
                  {formatTimer(remaining)}
                </p>
                <p className="mt-3 max-w-[15rem] truncate text-sm font-medium text-muted">{active.title}</p>
                <p className="mt-1 text-[12px] tabular-nums text-faint">
                  {active.status === 'paused' ? 'Paused' : 'Breathe in… and out'} · {active.plannedMinutes} min
                </p>
              </motion.div>
            </div>

            <div className="mt-6 w-full max-w-sm rounded-2xl border border-hairline bg-fill px-4 py-3 text-center" aria-live="off">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">What to do · {MODES[active.intensity].label}</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink">{sessionInstruction(active.title, active.intensity)}</p>
            </div>

            {locked ? (
              <>
                <HoldToUnlock className="mt-6" onUnlock={actions.unlockFocusLock} />
                <p className="mt-3 max-w-xs text-center text-[12px] leading-relaxed text-faint">
                  {active.distractionCount > 0
                    ? 'Focus Lock was broken, so the bonus is gone, but your minutes still count. Stay with it.'
                    : `Stay in StudyFit until the timer ends to earn the +${XP_FOCUS_LOCK_BONUS} XP Unbroken Focus Bonus.`}
                </p>
              </>
            ) : (
              <>
                <div className="mt-6 flex items-center gap-3">
                  <Button variant="secondary" size="icon" icon={RotateCcw} aria-label="Reset timer" onClick={actions.resetSession} className="size-14 rounded-full" />
                  {running ? (
                    <Button variant="primary" size="lg" icon={Pause} onClick={actions.pauseSession} className="h-16 w-36 rounded-full text-base">
                      Pause
                    </Button>
                  ) : (
                    <Button variant="brand" size="lg" icon={Play} onClick={actions.resumeSession} className="h-16 w-36 rounded-full text-base">
                      {elapsedMs(active, nowMs) > 0 ? 'Resume' : 'Start'}
                    </Button>
                  )}
                  <Button variant="secondary" size="icon" icon={Check} aria-label="Finish and debrief" onClick={finishEarly} className="size-14 rounded-full" />
                </div>
                <p className="mt-3 text-[12px] text-faint">Finish early any time. You’ll still log the minutes you put in.</p>
              </>
            )}
          </main>
          )}

          {questionMode ? null : (
          <footer className="relative mx-auto w-full max-w-md px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
            <SoundToggles compact />
            <div className="mt-3">
              <VolumeControl />
            </div>
          </footer>
          )}

          <AnimatePresence>
            {broken ? (
              <motion.div
                key={`broken-${broken.count}`}
                className="absolute inset-0 z-10 grid place-items-center bg-canvas/85 px-6 backdrop-blur-md"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                role="alertdialog"
                aria-labelledby="focus-broken-title"
                aria-describedby="focus-broken-body"
              >
                <motion.div
                  initial={{ scale: 0.92, y: 16 }}
                  animate={{ scale: 1, y: 0, x: [0, -8, 8, -5, 5, 0] }}
                  transition={{ scale: { type: 'spring', stiffness: 320, damping: 22 }, x: { duration: 0.45, delay: 0.1 } }}
                  className="w-full max-w-sm rounded-[28px] border border-red-500/30 bg-elevated p-6 text-center shadow-[0_40px_90px_-40px_rgba(0,0,0,0.85)]"
                >
                  <span className="mx-auto grid size-14 place-items-center rounded-full bg-red-500/15">
                    <ShieldAlert className="size-7 text-red-500" strokeWidth={2.2} aria-hidden />
                  </span>
                  <h2 id="focus-broken-title" className="mt-4 text-[20px] font-semibold text-ink">
                    Focus Lock Broken — You left StudyFit for {broken.seconds}s
                  </h2>
                  <p id="focus-broken-body" className="mt-2 text-[13px] leading-relaxed text-muted">
                    The +{XP_FOCUS_LOCK_BONUS} XP Unbroken Focus Bonus is gone for this session. Your focus minutes still count, so finish strong.
                  </p>
                  <Button variant="brand" size="lg" className="mt-5 w-full" onClick={() => setBroken(null)} autoFocus>
                    Back to focus
                  </Button>
                </motion.div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
