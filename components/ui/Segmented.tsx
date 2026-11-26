'use client';

import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { cn } from '@/lib/cn';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

/** Segmented control with a spring-physics sliding indicator. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  size = 'md',
  ariaLabel,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: 'sm' | 'md';
  ariaLabel?: string;
}) {
  const layoutId = useId();
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('relative flex rounded-2xl border border-hairline bg-fill p-1', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative z-0 flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl font-medium transition-colors',
              size === 'sm' ? 'h-8 px-2.5 text-[13px]' : 'h-10 px-3 text-sm',
              selected ? 'text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {selected ? (
              <motion.span
                layoutId={`seg-${layoutId}`}
                className="absolute inset-0 -z-10 rounded-xl border border-hairline bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.25)]"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            ) : null}
            {Icon ? <Icon className="size-4" strokeWidth={2.25} aria-hidden /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
