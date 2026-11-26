'use client';

import { motion } from 'framer-motion';
import { Check, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { RAG_META } from '@/lib/constants';
import { cn } from '@/lib/cn';
import type { Rag } from '@/lib/types';

/** Toggle chip with a tactile press state. */
export function Chip({
  selected,
  onClick,
  children,
  icon: Icon,
  color,
  className,
  disabled,
  ariaLabel,
}: {
  selected?: boolean;
  onClick?: () => void;
  children: ReactNode;
  icon?: LucideIcon;
  color?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={ariaLabel}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors disabled:opacity-40',
        selected ? 'border-transparent text-ink' : 'border-hairline bg-fill text-muted hover:text-ink',
        className,
      )}
      style={
        selected
          ? {
              backgroundColor: color ? `${color}24` : 'color-mix(in oklab, var(--ink) 10%, transparent)',
              boxShadow: `inset 0 0 0 1px ${color ? `${color}66` : 'var(--hairline-strong)'}`,
            }
          : undefined
      }
    >
      {selected ? (
        <Check className="size-3.5" strokeWidth={2.75} style={color ? { color } : undefined} aria-hidden />
      ) : Icon ? (
        <Icon className="size-3.5" strokeWidth={2.25} aria-hidden />
      ) : null}
      {children}
    </motion.button>
  );
}

export function RagPill({ rag, size = 'md', onClick, label }: { rag: Rag | null; size?: 'sm' | 'md'; onClick?: () => void; label?: string }) {
  const meta = rag ? RAG_META[rag] : null;
  const content = (
    <>
      <span className="size-1.5 rounded-full" style={{ backgroundColor: meta?.color ?? 'var(--faint)' }} aria-hidden />
      {label ?? (meta ? meta.short : 'Unrated')}
    </>
  );
  const classes = cn(
    'inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium',
    size === 'sm' ? 'h-5 px-2 text-[11px]' : 'h-6 px-2.5 text-xs',
    meta ? 'text-ink' : 'text-faint',
  );
  const style = { backgroundColor: meta ? `${meta.color}1F` : 'var(--fill)', boxShadow: `inset 0 0 0 1px ${meta ? `${meta.color}40` : 'var(--hairline)'}` };
  if (!onClick) return <span className={classes} style={style}>{content}</span>;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      onClick={onClick}
      className={cn(classes, 'transition hover:brightness-110')}
      style={style}
      aria-label={`Rating: ${meta ? meta.label : 'unrated'}. Tap to change.`}
    >
      {content}
    </motion.button>
  );
}
