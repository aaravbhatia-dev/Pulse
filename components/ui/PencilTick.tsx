import { cn } from '@/lib/cn';

/**
 * Phase 8C "pencil tick": the one glyph for "done" / "marked correct". A ring arc
 * (the rings motif) with a hand-drawn check, instead of a generic check icon.
 */
export function PencilTick({ className, color = '#10B981', label = 'Done' }: { className?: string; color?: string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn('size-5', className)} role="img" aria-label={label}>
      <circle cx="12" cy="12" r="9.5" stroke={color} strokeOpacity="0.25" strokeWidth="2" />
      <path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <path d="M7.4 12.6c1.1.9 2 1.9 2.8 3.1.2.3.6.3.8 0 1.6-2.9 3.6-5.3 6-7.4" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
