'use client';

import { useNow } from '@/hooks/useNow';
import { countdownParts } from '@/lib/dates';
import { cn } from '@/lib/cn';

/** Live countdown with tabular figures so digits never jitter. */
export function Countdown({ target, className, compact = false }: { target: Date; className?: string; compact?: boolean }) {
  const now = useNow(1000);
  const parts = countdownParts(target, now);
  if (parts.past) return <span className={cn('tabular-nums', className)}>Now</span>;
  const pad = (n: number) => String(n).padStart(2, '0');
  let units: [number, string][] = [
    [parts.days, 'd'],
    [parts.hours, 'h'],
    [parts.minutes, 'm'],
    [parts.seconds, 's'],
  ];
  while (units.length > 2 && units[0][0] === 0) units = units.slice(1);
  const visible = units.slice(0, compact ? 2 : 3);
  return (
    <span className={cn('tabular-nums', className)} aria-label={visible.map(([v, u]) => `${v}${u}`).join(' ')}>
      {visible.map(([value, unit], index) => (
        <span key={unit}>
          {index === 0 ? value : pad(value)}
          <span className="ml-px mr-1 text-[0.72em] font-medium opacity-60">{unit}</span>
        </span>
      ))}
    </span>
  );
}
