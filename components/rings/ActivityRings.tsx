'use client';

import { motion } from 'framer-motion';
import { useId, type ReactNode } from 'react';

export type RingId = 'focus' | 'syllabus' | 'wellness';

export interface RingDatum {
  id: RingId;
  label: string;
  /** Fraction of goal (1 = closed; >1 draws an overachievement lap). */
  value: number;
  color: string;
  from: string;
  to: string;
}

export const RING_STYLES: Record<RingId, { label: string; color: string; from: string; to: string }> = {
  focus: { label: 'Focus', color: '#3B82F6', from: '#60A5FA', to: '#2563EB' },
  syllabus: { label: 'Syllabus', color: '#10B981', from: '#34D399', to: '#059669' },
  wellness: { label: 'Wellness', color: '#F59E0B', from: '#FCD34D', to: '#D97706' },
};

/**
 * Three concentric activity rings. Fills animate via SVG stroke-dashoffset;
 * values above 100% draw a second lap with a soft end shadow.
 */
export function ActivityRings({
  rings,
  size = 220,
  stroke,
  gap,
  selected = null,
  onSelect,
  children,
}: {
  rings: RingDatum[];
  size?: number;
  stroke?: number;
  gap?: number;
  selected?: RingId | null;
  onSelect?: (id: RingId) => void;
  children?: ReactNode;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const s = stroke ?? Math.round(size * 0.105);
  const g = gap ?? Math.max(3, Math.round(size * 0.022));
  const summary = rings.map((ring) => `${ring.label} ${Math.round(ring.value * 100)}%`).join(', ');

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        className="-rotate-90 overflow-visible"
        role="img"
        aria-label={`Activity rings: ${summary}`}
      >
        <defs>
          {rings.map((ring) => (
            <linearGradient key={ring.id} id={`${uid}-${ring.id}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={ring.from} />
              <stop offset="100%" stopColor={ring.to} />
            </linearGradient>
          ))}
          <filter id={`${uid}-lap`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation={s * 0.18} floodColor="#000" floodOpacity="0.55" />
          </filter>
        </defs>
        {rings.map((ring, index) => {
          const r = size / 2 - s / 2 - index * (s + g);
          const c = 2 * Math.PI * r;
          const value = Math.max(0, Number.isFinite(ring.value) ? ring.value : 0);
          const first = Math.min(1, value);
          const lap = Math.min(1, Math.max(0, value - 1));
          const dimmed = selected != null && selected !== ring.id;
          return (
            <g
              key={ring.id}
              onClick={onSelect ? () => onSelect(ring.id) : undefined}
              style={{ opacity: dimmed ? 0.28 : 1, transition: 'opacity 220ms ease', cursor: onSelect ? 'pointer' : undefined }}
            >
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ring.color} strokeOpacity={0.17} strokeWidth={s} />
              <motion.circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={`url(#${uid}-${ring.id})`}
                strokeWidth={s}
                strokeLinecap="round"
                strokeDasharray={c}
                initial={{ strokeDashoffset: c }}
                animate={{ strokeDashoffset: c * (1 - first) }}
                transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1], delay: 0.08 * index }}
                style={{ opacity: first > 0.001 ? 1 : 0 }}
              />
              {lap > 0 ? (
                <motion.circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={ring.to}
                  strokeWidth={s}
                  strokeLinecap="round"
                  strokeDasharray={c}
                  filter={`url(#${uid}-lap)`}
                  initial={{ strokeDashoffset: c }}
                  animate={{ strokeDashoffset: c * (1 - lap) }}
                  transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 1 + 0.08 * index }}
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      {children ? <div className="pointer-events-none absolute inset-0 grid place-items-center">{children}</div> : null}
    </div>
  );
}

/** Small inline rings for leaderboard rows and the sidebar. */
export function MiniRings({ focus, syllabus, wellness, size = 28 }: { focus: number; syllabus: number; wellness: number; size?: number }) {
  return (
    <ActivityRings
      size={size}
      stroke={Math.max(2.5, size * 0.12)}
      gap={Math.max(1, size * 0.05)}
      rings={[
        { id: 'focus', value: focus, ...RING_STYLES.focus },
        { id: 'syllabus', value: syllabus, ...RING_STYLES.syllabus },
        { id: 'wellness', value: wellness, ...RING_STYLES.wellness },
      ]}
    />
  );
}
