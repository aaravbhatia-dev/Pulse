'use client';

import type { CSSProperties } from 'react';

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  accent = '#3B82F6',
  ariaLabel,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  accent?: string;
  ariaLabel: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      className="sf-range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={ariaLabel}
      onChange={(event) => onChange(Number(event.target.value))}
      style={{ '--accent': accent, '--fill-pct': `${pct}%` } as CSSProperties}
    />
  );
}
