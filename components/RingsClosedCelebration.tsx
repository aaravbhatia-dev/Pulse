'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Share2, Zap } from 'lucide-react';
import { useEffect, useRef, type MouseEvent } from 'react';
import { RING_STYLES, type RingId } from '@/components/rings/ActivityRings';
import { Button } from '@/components/ui/Button';
import { BALANCE_MULTIPLIER } from '@/lib/constants';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { RingBar } from '@/components/ui/Motifs';

const RING_ORDER: RingId[] = ['focus', 'syllabus', 'wellness'];
const PARTICLE_COLORS = [RING_STYLES.focus.color, RING_STYLES.syllabus.color, RING_STYLES.wellness.color];
const PARTICLE_COUNT = 24;
const SIZE = 248;
const STROKE = 24;
const GAP = 6;

/** 24 geometric shards on evenly spread angles (deterministic, so no jitter between renders). */
const PARTICLES = Array.from({ length: PARTICLE_COUNT }, (_, i) => {
  const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (i % 2 ? 0.09 : -0.05);
  const distance = 150 + (i % 3) * 44 + (i % 4) * 9;
  return {
    id: i,
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance,
    color: PARTICLE_COLORS[i % 3],
    shape: (['circle', 'square', 'triangle'] as const)[Math.floor(i / 3) % 3],
    size: 8 + (i % 3) * 3,
    spin: (i % 2 ? 1 : -1) * (120 + (i % 5) * 40),
  };
});

function CelebrationRings() {
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} className="-rotate-90 overflow-visible" aria-hidden>
      <defs>
        {RING_ORDER.map((id) => (
          <linearGradient key={id} id={`celebrate-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={RING_STYLES[id].from} />
            <stop offset="100%" stopColor={RING_STYLES[id].to} />
          </linearGradient>
        ))}
      </defs>
      {RING_ORDER.map((id, index) => {
        const r = SIZE / 2 - STROKE / 2 - index * (STROKE + GAP);
        const c = 2 * Math.PI * r;
        const color = RING_STYLES[id].color;
        return (
          <g key={id}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={r} fill="none" stroke={color} strokeOpacity={0.16} strokeWidth={STROKE} />
            {/* Fill to 100%, then breathe with a coloured glow. */}
            <motion.circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={r}
              fill="none"
              stroke={`url(#celebrate-${id})`}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={c}
              initial={{ strokeDashoffset: c * 0.35 }}
              animate={{
                strokeDashoffset: 0,
                filter: [`drop-shadow(0 0 0px ${color})`, `drop-shadow(0 0 16px ${color})`, `drop-shadow(0 0 6px ${color})`],
              }}
              transition={{
                strokeDashoffset: { duration: 0.75, ease: [0.22, 1, 0.36, 1], delay: 0.06 * index },
                filter: { duration: 1.8, delay: 0.55 + 0.08 * index, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' },
              }}
            />
            {/* Light sweep travelling around each ring. */}
            <motion.circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={r}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity={0.6}
              strokeWidth={STROKE * 0.42}
              strokeLinecap="round"
              strokeDasharray={`${c * 0.09} ${c}`}
              initial={{ strokeDashoffset: 0, opacity: 0 }}
              animate={{ strokeDashoffset: -c, opacity: [0, 1, 1, 0] }}
              transition={{ duration: 1.5, delay: 0.7 + 0.12 * index, ease: [0.45, 0, 0.2, 1], repeat: 1, repeatDelay: 1.4 }}
            />
          </g>
        );
      })}
    </svg>
  );
}

function Burst() {
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2" aria-hidden>
      {PARTICLES.map((p) => (
        <motion.span
          key={p.id}
          className="absolute block"
          style={{
            width: p.size,
            height: p.size,
            marginLeft: -p.size / 2,
            marginTop: -p.size / 2,
            backgroundColor: p.color,
            borderRadius: p.shape === 'circle' ? 999 : p.shape === 'square' ? 2 : 0,
            clipPath: p.shape === 'triangle' ? 'polygon(50% 0%, 100% 100%, 0% 100%)' : undefined,
          }}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
          animate={{ x: p.x, y: p.y, scale: [0, 1.15, 0.7], opacity: [1, 1, 0], rotate: p.spin }}
          transition={{
            x: { type: 'spring', stiffness: 110, damping: 13, mass: 0.7, delay: 0.42 },
            y: { type: 'spring', stiffness: 110, damping: 13, mass: 0.7, delay: 0.42 },
            scale: { duration: 1.5, times: [0, 0.25, 1], delay: 0.42 },
            opacity: { duration: 1.6, times: [0, 0.65, 1], delay: 0.42 },
            rotate: { duration: 1.6, ease: 'easeOut', delay: 0.42 },
          }}
        />
      ))}
    </div>
  );
}

/**
 * Full-screen "All 3 Rings Closed" moment, opened by the store the instant the third ring
 * reaches 100% (once per calendar date) or from Settings → Preview Celebration.
 */
export function RingsClosedCelebration({ onShare }: { onShare: () => void }) {
  const { celebration, actions } = useStudyFit();
  const cardRef = useRef<HTMLDivElement>(null);
  const open = Boolean(celebration);

  useEffect(() => {
    if (!open) return;
    navigator.vibrate?.([30, 50, 80]);
    const focusTimer = window.setTimeout(() => cardRef.current?.querySelector<HTMLButtonElement>('[data-autofocus]')?.focus({ preventScroll: true }), 650);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') actions.dismissCelebration();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, actions]);

  return (
    <AnimatePresence>
      {celebration ? (
        <motion.div
          key={`${celebration.date}-${celebration.preview ? 'preview' : 'live'}`}
          className="fixed inset-0 z-[85] flex flex-col items-center justify-center overflow-hidden bg-canvas/80 px-5 backdrop-blur-xl"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="celebration-title"
          onClick={(event: MouseEvent<HTMLDivElement>) => {
            if (event.target === event.currentTarget) actions.dismissCelebration();
          }}
        >
          {/* Phase 8C finish-line ribbon: reserved for milestones like this one. */}
          <div className="motif-finish-line" aria-hidden />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(40% 32% at 50% 40%, rgba(59,130,246,0.16), transparent 70%), radial-gradient(30% 26% at 58% 46%, rgba(16,185,129,0.12), transparent 70%), radial-gradient(26% 22% at 44% 48%, rgba(245,158,11,0.12), transparent 70%)',
            }}
          />
          <motion.div
            className="relative grid place-items-center"
            style={{ width: SIZE, height: SIZE }}
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: [0.7, 1.06, 1], opacity: 1 }}
            transition={{ duration: 0.7, times: [0, 0.6, 1], ease: [0.22, 1, 0.36, 1] }}
          >
            <Burst />
            <CelebrationRings />
            <motion.div
              className="pointer-events-none absolute inset-0 grid place-items-center"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.55 }}
            >
              <span className="grid size-16 place-items-center rounded-full bg-brand/15">
                <Zap className="size-8 fill-brand text-brand" strokeWidth={2} aria-hidden />
              </span>
            </motion.div>
          </motion.div>

          <motion.div
            ref={cardRef}
            className="relative mt-8 w-full max-w-sm rounded-[28px] border border-hairline bg-elevated/95 p-5 text-center shadow-[0_40px_90px_-40px_rgba(0,0,0,0.85)]"
            initial={{ y: 40, opacity: 0, scale: 0.96 }}
            animate={{ y: [40, -6, 0], opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            {celebration.preview ? (
              <span className="mb-2 inline-block rounded-full bg-ink/[0.07] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">Preview</span>
            ) : null}
            <h2 id="celebration-title" className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.01em] text-ink">
              All 3 rings closed
            </h2>
            <RingBar className="mx-auto mt-3" />
            <p className="motif-highlighter mt-3 text-[14px] font-bold text-ink">{BALANCE_MULTIPLIER}× Balance Multiplier active</p>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              Focus, Syllabus and Wellness all hit 100% today. Every XP point you earned today counts {BALANCE_MULTIPLIER}× on the squad leaderboard.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <Button
                variant="brand"
                size="lg"
                icon={Share2}
                onClick={() => {
                  actions.dismissCelebration();
                  onShare();
                }}
              >
                Share to Instagram Story
              </Button>
              <Button data-autofocus variant="secondary" size="lg" onClick={actions.dismissCelebration}>
                Keep going
              </Button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
