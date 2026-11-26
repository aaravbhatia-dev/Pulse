'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  HeartPulse,
  Lock,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Share2,
  Timer,
  Users,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityRings, MiniRings, RING_STYLES } from '@/components/rings/ActivityRings';
import { HoldToUnlock } from '@/components/train/HoldToUnlock';
import { useAmbient } from '@/components/train/AmbientProvider';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Slider } from '@/components/ui/Slider';
import { type AmbientKind } from '@/hooks/useAmbientSound';
import { cn } from '@/lib/cn';
import { BALANCE_MULTIPLIER, MODES, RAG_META, STORAGE_KEYS, STRESS_LABELS, XP_FOCUS_LOCK_BONUS } from '@/lib/constants';
import { effectiveFocusGoal, isRecoveryDay } from '@/lib/metrics';
import { estimateFromCounts } from '@/lib/scheduler';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import type { Intensity, WellnessLog } from '@/lib/types';

// ─────────────────────────────────────────────────────────────────────────────
// StudyFit Feature Tour: five interactive steps shown right after onboarding
// (and replayable from the "?" Guide button). Each step has a small hands-on
// demo using the real app logic, so what students try here behaves exactly
// like the real screens.
// ─────────────────────────────────────────────────────────────────────────────

export function isTourCompleted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.tourCompleted) != null;
  } catch {
    return true; // storage blocked: don't nag on every visit
  }
}

export function markTourCompleted(): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.tourCompleted, new Date().toISOString());
  } catch {
    // Storage unavailable: the tour may show again next visit.
  }
}

// ── Step demos ────────────────────────────────────────────────────────────────

function DemoPanel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl border border-hairline bg-fill p-4', className)}>{children}</div>;
}

function RingsDemo() {
  const start = { focus: 0.42, syllabus: 0.25, wellness: 0.6 };
  const [values, setValues] = useState(start);
  const allClosed = values.focus >= 1 && values.syllabus >= 1 && values.wellness >= 1;
  const bump = (key: keyof typeof values, by: number) => setValues((v) => ({ ...v, [key]: Math.min(1, Math.round((v[key] + by) * 100) / 100) }));
  const actions: { key: keyof typeof values; label: string; by: number; color: string }[] = [
    { key: 'focus', label: '+25 min', by: 0.28, color: RING_STYLES.focus.color },
    { key: 'syllabus', label: '+1 debrief', by: 0.25, color: RING_STYLES.syllabus.color },
    { key: 'wellness', label: 'Check in', by: 0.2, color: RING_STYLES.wellness.color },
  ];
  return (
    <DemoPanel>
      <div className="flex items-center gap-4">
        <ActivityRings
          size={132}
          stroke={13}
          rings={[
            { id: 'focus', value: values.focus, ...RING_STYLES.focus },
            { id: 'syllabus', value: values.syllabus, ...RING_STYLES.syllabus },
            { id: 'wellness', value: values.wellness, ...RING_STYLES.wellness },
          ]}
        >
          <AnimatePresence mode="wait">
            {allClosed ? (
              <motion.span key="zap" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }}>
                <Zap className="size-7 fill-brand text-brand" aria-hidden />
              </motion.span>
            ) : null}
          </AnimatePresence>
        </ActivityRings>
        <div className="min-w-0 flex-1 space-y-1.5">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              onClick={() => bump(action.key, action.by)}
              disabled={values[action.key] >= 1}
              className="flex w-full items-center gap-2 rounded-xl border border-hairline bg-surface px-3 py-2 text-left text-[13px] font-medium text-ink transition hover:bg-ink/[0.05] disabled:opacity-50"
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: action.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{action.label}</span>
              <span className="tabular-nums text-muted">{values[action.key] >= 1 ? <Check className="size-3.5" strokeWidth={3} aria-label="Closed" /> : `${Math.round(values[action.key] * 100)}%`}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-[12px]">
        <span className={cn('font-semibold', allClosed ? 'text-brand' : 'text-muted')} aria-live="polite">
          {allClosed ? `All 3 closed: ${BALANCE_MULTIPLIER}× Balance Multiplier!` : 'Tap the actions to close each ring.'}
        </span>
        <button type="button" onClick={() => setValues(start)} className="inline-flex items-center gap-1 text-muted hover:text-ink">
          <RotateCcw className="size-3" aria-hidden /> Reset
        </button>
      </div>
    </DemoPanel>
  );
}

const SOUNDS: { kind: AmbientKind; label: string }[] = [
  { kind: 'brown', label: 'Brown Noise' },
  { kind: 'rain', label: 'Soft Rain' },
  { kind: 'drone', label: 'Deep Focus' },
];

function TrainDemo() {
  const ambient = useAmbient();
  const [mode, setMode] = useState<Intensity>('drill');
  const [locked, setLocked] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const ambientRef = useRef(ambient);
  ambientRef.current = ambient;

  useEffect(() => () => ambientRef.current.stop(), []);

  return (
    <DemoPanel className="space-y-3">
      <div className="grid grid-cols-3 gap-1.5">
        {(['warmup', 'drill', 'match'] as Intensity[]).map((intensity) => (
          <button
            key={intensity}
            type="button"
            aria-pressed={mode === intensity}
            onClick={() => {
              setMode(intensity);
              setLocked(intensity !== 'warmup');
              setUnlocked(false);
            }}
            className={cn(
              'rounded-xl border px-2 py-2 text-center transition-colors',
              mode === intensity ? 'border-transparent bg-brand/15 shadow-[inset_0_0_0_1.5px_#FF5A36]' : 'border-hairline bg-surface hover:bg-ink/[0.05]',
            )}
          >
            <span className="block text-[12px] font-semibold text-ink">{MODES[intensity].label}</span>
            <span className="block text-[11px] tabular-nums text-muted">{MODES[intensity].minutes} min</span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3 rounded-xl border border-hairline bg-surface p-3">
        <Lock className="size-4 shrink-0 text-brand" aria-hidden />
        <span className="min-w-0 flex-1 text-[13px] text-ink">
          Focus Lock <span className="text-muted">{locked ? `on · +${XP_FOCUS_LOCK_BONUS} XP if unbroken` : 'off'}</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={locked}
          aria-label="Focus Lock"
          onClick={() => {
            setLocked((v) => !v);
            setUnlocked(false);
          }}
          className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', locked ? 'bg-brand' : 'bg-ink/15')}
        >
          <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 34 }} className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow', locked ? 'right-0.5' : 'left-0.5')} />
        </button>
      </div>
      {locked ? (
        <div className="flex items-center gap-4">
          <HoldToUnlock size="sm" onUnlock={() => setUnlocked(true)} label="Try it: hold 3s" />
          <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-muted" aria-live="polite">
            {unlocked ? 'Unlocked. In a real session that ends the lock, so quitting is always a deliberate choice.' : 'While locked, Stop and Reset are replaced by this hold-to-unlock ring.'}
          </p>
        </div>
      ) : null}
      <div>
        <p className="mb-1.5 text-[12px] font-medium text-muted">Ambient soundscapes (tap to listen)</p>
        <div className="flex flex-wrap gap-1.5">
          {SOUNDS.map((sound) => (
            <Chip key={sound.kind} selected={ambient.kind === sound.kind} color="#FF5A36" onClick={() => ambient.toggle(sound.kind)}>
              {sound.label}
            </Chip>
          ))}
        </div>
      </div>
    </DemoPanel>
  );
}

function Stepper({ label, color, value, onChange }: { label: string; color: string; value: number; onChange: (value: number) => void }) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-xl border border-hairline bg-surface p-2">
      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink">
        <span className="size-2 rounded-full" style={{ backgroundColor: color }} aria-hidden />
        {label}
      </span>
      <div className="flex items-center gap-1.5">
        <button type="button" aria-label={`Fewer ${label} topics`} onClick={() => onChange(Math.max(0, value - 1))} className="grid size-7 place-items-center rounded-lg bg-fill text-muted hover:text-ink">
          <Minus className="size-3.5" aria-hidden />
        </button>
        <span className="w-6 text-center text-[16px] font-semibold tabular-nums text-ink" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label={`More ${label} topics`} onClick={() => onChange(Math.min(30, value + 1))} className="grid size-7 place-items-center rounded-lg bg-fill text-muted hover:text-ink">
          <Plus className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function PlanDemo() {
  const [red, setRed] = useState(3);
  const [amber, setAmber] = useState(4);
  const [green, setGreen] = useState(2);
  const [days, setDays] = useState(10);
  const estimate = useMemo(() => estimateFromCounts({ red, amber, green, unrated: 0 }, days), [red, amber, green, days]);
  return (
    <DemoPanel className="space-y-3">
      <div className="grid grid-cols-3 gap-1.5">
        <Stepper label={RAG_META.red.short} color={RAG_META.red.color} value={red} onChange={setRed} />
        <Stepper label={RAG_META.amber.short} color={RAG_META.amber.color} value={amber} onChange={setAmber} />
        <Stepper label={RAG_META.green.short} color={RAG_META.green.color} value={green} onChange={setGreen} />
      </div>
      <div>
        <p className="mb-1.5 text-[12px] font-medium tabular-nums text-muted">Study days before the test · {days}</p>
        <Slider value={days} min={2} max={30} onChange={setDays} accent="#10B981" ariaLabel="Study days before the test" />
      </div>
      <div className="rounded-xl border border-hairline bg-surface p-3" aria-live="polite">
        {estimate.topicCount === 0 ? (
          <p className="text-[13px] text-muted">Add some topics to see the estimate.</p>
        ) : (
          <>
            <p className="flex items-baseline gap-2">
              <span className="text-[26px] font-semibold leading-none tabular-nums text-ink">{estimate.perDayFull}</span>
              <span className="text-[13px] font-medium text-muted">min/day needed</span>
            </p>
            <p className="mt-1 text-[12px] tabular-nums text-muted">
              {Math.floor(estimate.fullMinutes / 60)}h {String(estimate.fullMinutes % 60).padStart(2, '0')}m total · bare minimum {estimate.perDayEssential} min/day
              {estimate.overCapacity ? ' · more than 4h a day, so add days' : ''}
            </p>
          </>
        )}
      </div>
    </DemoPanel>
  );
}

function WellnessDemo() {
  const { data } = useStudyFitData();
  const goal = data.profile.dailyFocusGoal;
  const [sleep, setSleep] = useState(7.5);
  const [stress, setStress] = useState(2);
  const log: WellnessLog = { id: 'tour', date: '2000-01-01', sleepHours: sleep, stress, hydrationGlasses: 0, mood: null, recoveryBreaks: 0, checkedInAt: null };
  const recovery = isRecoveryDay(log);
  const target = effectiveFocusGoal(goal, log);
  return (
    <DemoPanel className="space-y-3">
      <div>
        <p className="mb-1.5 text-[12px] font-medium tabular-nums text-muted">Last night’s sleep · {sleep}h</p>
        <Slider value={sleep} min={4} max={10} step={0.5} onChange={setSleep} accent="#D97706" ariaLabel="Hours of sleep" />
      </div>
      <div>
        <p className="mb-1.5 text-[12px] font-medium text-muted">Stress · {STRESS_LABELS[stress]}</p>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5].map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={stress === level}
              aria-label={`Stress ${level}: ${STRESS_LABELS[level]}`}
              onClick={() => setStress(level)}
              className={cn(
                'h-9 flex-1 rounded-xl border text-[13px] font-semibold tabular-nums transition-colors',
                stress === level ? 'border-transparent bg-wellness/20 text-ink shadow-[inset_0_0_0_1.5px_#F59E0B]' : 'border-hairline bg-surface text-muted hover:text-ink',
              )}
            >
              {level}
            </button>
          ))}
        </div>
      </div>
      <motion.div
        key={recovery ? 'recovery' : 'normal'}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn('flex items-center gap-3 rounded-xl border p-3', recovery ? 'border-wellness/40 bg-wellness/10' : 'border-hairline bg-surface')}
        aria-live="polite"
      >
        {recovery ? <Moon className="size-5 shrink-0 text-wellness" aria-hidden /> : <Activity className="size-5 shrink-0 text-focus" aria-hidden />}
        <span className="min-w-0 flex-1 text-[13px] text-ink">
          {recovery ? (
            <>
              <span className="font-semibold">Recovery mode:</span> today’s Focus target drops from {goal} to{' '}
              <span className="font-semibold tabular-nums">{target} min</span>, Warm-Ups first.
            </>
          ) : (
            <>
              Today’s Focus target: <span className="font-semibold tabular-nums">{target} min</span>. You’re good to train.
            </>
          )}
        </span>
      </motion.div>
    </DemoPanel>
  );
}

function SquadsDemo() {
  const [kudos, setKudos] = useState(4);
  const [given, setGiven] = useState(false);
  return (
    <DemoPanel>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1 space-y-2.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Squad invite code</p>
            <p className="mt-1 font-mono text-[22px] font-semibold tracking-[0.18em] text-ink">K7P2QM</p>
          </div>
          <div className="rounded-xl border border-hairline bg-surface p-2.5">
            <p className="text-[12px] text-ink">
              <span className="font-semibold">Aanya</span> closed all 3 rings
            </p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              aria-pressed={given}
              onClick={() => {
                setGiven((g) => !g);
                setKudos((k) => (given ? k - 1 : k + 1));
              }}
              className={cn(
                'mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold tabular-nums transition-colors',
                given ? 'border-brand/40 bg-brand/15 text-ink' : 'border-hairline bg-fill text-muted hover:text-ink',
              )}
            >
              <Zap className={cn('size-3.5', given && 'fill-brand text-brand')} aria-hidden /> Kudos · {kudos}
            </motion.button>
          </div>
        </div>
        <div className="flex aspect-[9/16] w-[88px] shrink-0 flex-col items-center justify-between rounded-2xl border border-hairline bg-[#09090B] p-2 text-center shadow-[0_20px_40px_-24px_rgba(0,0,0,0.8)]" aria-label="Instagram story preview">
          <span className="text-[8px] font-bold text-white">StudyFit</span>
          <MiniRings focus={1.1} syllabus={1} wellness={1.05} size={52} />
          <span className="text-[7px] font-semibold leading-tight text-zinc-300">All 3 rings closed</span>
          <span className="inline-flex items-center gap-0.5 text-[7px] text-zinc-500">
            <Share2 className="size-2" aria-hidden /> Story
          </span>
        </div>
      </div>
    </DemoPanel>
  );
}

// ── Steps ─────────────────────────────────────────────────────────────────────

interface TourStep {
  id: string;
  icon: LucideIcon;
  color: string;
  title: string;
  body: string;
  points: string[];
  demo: () => ReactNode;
}

const STEPS: TourStep[] = [
  {
    id: 'today',
    icon: Activity,
    color: '#3B82F6',
    title: 'Today & your 3 Rings',
    body: 'Every day you have three rings to close. Close all three for a 1.5× Balance Multiplier on your XP.',
    points: [
      'Blue Focus ring: minutes of focused study, measured by the timer.',
      'Emerald Syllabus ring: topic reps. Every debriefed session counts as one.',
      'Amber Wellness ring: sleep, low stress, water and recovery breaks.',
    ],
    demo: () => <RingsDemo />,
  },
  {
    id: 'train',
    icon: Timer,
    color: '#FF5A36',
    title: 'Train & Focus Lock',
    body: 'Pick a workout, choose a topic and press start. The timer takes over the whole screen.',
    points: [
      'Warm-Up 25 min (active recall), Drill Set 45 min (topical past-paper questions), Match Sim 90 min (a full past paper in one sitting).',
      'Ambient soundscapes are generated live with Web Audio: Brown Noise, Soft Rain and Deep Focus.',
      `Focus Lock goes fullscreen and keeps the screen awake. Leave StudyFit and it flags it. Stay locked to the end for +${XP_FOCUS_LOCK_BONUS} XP.`,
    ],
    demo: () => <TrainDemo />,
  },
  {
    id: 'plan',
    icon: CalendarDays,
    color: '#10B981',
    title: 'Plan & Portion Estimator',
    body: 'Rate syllabus topics Red, Amber or Green. StudyFit turns them into a plan and works out the time it needs.',
    points: [
      'Cycle Test plans mix active recall, topical past-paper questions and a full timed past paper per subject, then add a recap.',
      'The Portion Estimator turns your Red/Amber/Green topics into the exact daily minutes you need.',
      'Add your IGCSE exam schedule for live countdowns. Exam Taper Mode kicks in 72 hours before each paper.',
    ],
    demo: () => <PlanDemo />,
  },
  {
    id: 'wellness',
    icon: HeartPulse,
    color: '#F59E0B',
    title: 'Wellness Guardrails',
    body: 'A 10-second morning check-in covers sleep, stress, water and mood. StudyFit adjusts your day to match.',
    points: [
      'Under 6 hours of sleep, or stress at 4 or higher, cuts your Focus target by 25% and puts Warm-Ups first.',
      'XP is capped while your Wellness ring is low, so the leaderboard never rewards burnout.',
      'Try it: drag the sleep slider below 6 hours.',
    ],
    demo: () => <WellnessDemo />,
  },
  {
    id: 'squads',
    icon: Users,
    color: '#A855F7',
    title: 'Squads & Instagram Sharing',
    body: 'Train with friends. Share a 6-character code to start a squad and compete on a weekly leaderboard.',
    points: [
      'The leaderboard ranks weekly XP, ring closures and streaks. Nobody sees your raw sleep or grades.',
      'Send Kudos when a squadmate sets a PR or closes their rings.',
      'Share your closed rings to Instagram Stories as a 1080×1920 card in one tap.',
    ],
    demo: () => <SquadsDemo />,
  },
];

// ── Tour shell ────────────────────────────────────────────────────────────────

export function FeatureTour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const cardRef = useRef<HTMLDivElement>(null);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  useEffect(() => {
    if (open) {
      setIndex(0);
      setDirection(1);
    }
  }, [open]);

  const finish = useCallback(() => {
    markTourCompleted();
    onClose();
  }, [onClose]);

  const go = useCallback(
    (delta: number) => {
      const next = index + delta;
      if (next < 0) return;
      if (next >= STEPS.length) {
        finish();
        return;
      }
      setDirection(delta);
      setIndex(next);
    },
    [index, finish],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (event.key === 'Escape') finish();
      else if (event.key === 'ArrowRight' && !typing) go(1);
      else if (event.key === 'ArrowLeft' && !typing) go(-1);
    };
    window.addEventListener('keydown', onKey);
    const focus = window.setTimeout(() => cardRef.current?.focus({ preventScroll: true }), 50);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(focus);
    };
  }, [open, go, finish]);

  const Icon = step.icon;

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="tour"
          className="fixed inset-0 z-[80] flex items-end justify-center bg-canvas/70 backdrop-blur-md sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <motion.div
            ref={cardRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tour-title"
            aria-describedby="tour-body"
            className="relative flex max-h-[94dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[30px] border border-hairline bg-elevated shadow-[0_40px_100px_-40px_rgba(0,0,0,0.85)] outline-none sm:rounded-[30px]"
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
          >
            <div className="flex items-center gap-3 px-5 pb-2 pt-5">
              <div className="flex flex-1 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={index + 1} aria-label="Tour progress">
                {STEPS.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setDirection(i > index ? 1 : -1);
                      setIndex(i);
                    }}
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10"
                    aria-label={`Go to step ${i + 1}: ${s.title}`}
                  >
                    <motion.span
                      className="block h-full rounded-full"
                      style={{ backgroundColor: step.color }}
                      initial={false}
                      animate={{ width: i <= index ? '100%' : '0%' }}
                      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </button>
                ))}
              </div>
              <button type="button" onClick={finish} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-medium text-muted hover:bg-ink/[0.06] hover:text-ink">
                Skip <X className="size-3.5" aria-hidden />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 pb-2">
              <AnimatePresence mode="wait" custom={direction} initial={false}>
                <motion.div
                  key={step.id}
                  custom={direction}
                  initial={{ x: direction * 40, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: direction * -40, opacity: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="flex items-center gap-3 pt-2">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl" style={{ backgroundColor: `${step.color}22`, color: step.color }}>
                      <Icon className="size-[22px]" strokeWidth={2.25} aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12px] font-semibold tabular-nums text-muted">
                        Step {index + 1} of {STEPS.length}
                      </p>
                      <h2 id="tour-title" className="text-[21px] font-semibold leading-tight text-ink">
                        {step.title}
                      </h2>
                    </div>
                  </div>
                  <p id="tour-body" className="mt-3 text-[14px] leading-relaxed text-muted">
                    {step.body}
                  </p>
                  <div className="mt-4">{step.demo()}</div>
                  <ul className="mt-4 space-y-2 pb-2">
                    {step.points.map((point) => (
                      <li key={point} className="flex gap-2.5 text-[13px] leading-relaxed text-ink">
                        <span className="mt-[7px] size-1.5 shrink-0 rounded-full" style={{ backgroundColor: step.color }} aria-hidden />
                        {point}
                      </li>
                    ))}
                  </ul>
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="flex items-center gap-2 border-t border-hairline px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-4">
              {index > 0 ? (
                <Button variant="ghost" icon={ArrowLeft} onClick={() => go(-1)}>
                  Back
                </Button>
              ) : (
                <span className="text-[12px] text-faint">Takes about a minute</span>
              )}
              <Button variant="brand" className="ml-auto min-w-[9rem]" iconRight={last ? Check : ArrowRight} onClick={() => go(1)}>
                {last ? 'Start training' : 'Next'}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
