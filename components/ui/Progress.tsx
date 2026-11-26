'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';

/** Thin meter: the unfilled track is a lighter step of the same hue. */
export function ProgressBar({
  value,
  color = '#3B82F6',
  className,
  height = 6,
  label,
}: {
  value: number;
  color?: string;
  className?: string;
  height?: number;
  label?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      className={cn('relative w-full overflow-hidden rounded-full', className)}
      style={{ height, backgroundColor: `${color}26` }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={label}
    >
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full"
        style={{ backgroundColor: color }}
        initial={{ width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 22 }}
      />
    </div>
  );
}

/** Segmented RAG distribution bar (green / amber / red / unrated) with 2px surface gaps. */
export function RagBar({
  green,
  amber,
  red,
  unrated,
  height = 8,
  className,
}: {
  green: number;
  amber: number;
  red: number;
  unrated: number;
  height?: number;
  className?: string;
}) {
  const total = Math.max(1, green + amber + red + unrated);
  const parts = [
    { key: 'green', value: green, color: '#10B981' },
    { key: 'amber', value: amber, color: '#F59E0B' },
    { key: 'red', value: red, color: '#EF4444' },
    { key: 'unrated', value: unrated, color: 'var(--track)' },
  ].filter((part) => part.value > 0);
  return (
    <div
      className={cn('flex w-full gap-[2px] overflow-hidden rounded-full', className)}
      style={{ height }}
      role="img"
      aria-label={`${green} exam ready, ${amber} getting there, ${red} need work, ${unrated} unrated`}
    >
      {parts.map((part) => (
        <span key={part.key} className="h-full rounded-full" style={{ width: `${(part.value / total) * 100}%`, backgroundColor: part.color }} />
      ))}
    </div>
  );
}
