import { cn } from '@/lib/cn';

/**
 * Phase 8C track lanes (gym): two diagonal lane lines with distance ticks across the
 * first, like a running track. Atmosphere only: low contrast, never a focal point.
 */
export function TrackLanes({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 120" fill="none" className={cn('pointer-events-none absolute text-ink', className)} aria-hidden>
      <g transform="rotate(-22 150 60)" stroke="currentColor" strokeLinecap="round">
        <line x1="-20" y1="50" x2="320" y2="50" strokeWidth="2" strokeOpacity="0.2" />
        <line x1="-20" y1="88" x2="320" y2="88" strokeWidth="2" strokeOpacity="0.15" />
        <line x1="120" y1="43" x2="120" y2="57" strokeWidth="2" strokeOpacity="0.2" />
        <line x1="180" y1="43" x2="180" y2="57" strokeWidth="2" strokeOpacity="0.2" />
        <line x1="240" y1="43" x2="240" y2="57" strokeWidth="2" strokeOpacity="0.2" />
      </g>
    </svg>
  );
}

/** A few soft points of light, scattered (hero and loading surfaces only). */
export function Sparkles({ className }: { className?: string }) {
  return (
    <div className={cn('pointer-events-none absolute inset-0', className)} aria-hidden>
      <span className="absolute left-[18%] top-[13%] size-2 rounded-full bg-ink opacity-40" />
      <span className="absolute right-[15%] top-[31%] size-1.5 rounded-full bg-ink opacity-30" />
      <span className="absolute bottom-[26%] left-[12%] size-[7px] rounded-full bg-ink opacity-30" />
    </div>
  );
}

/** Thin tri-colour bar in the ring colours, under a celebration headline. */
export function RingBar({ className }: { className?: string }) {
  return <span className={cn('block h-[5px] w-16 rounded-full bg-[linear-gradient(90deg,#3B82F6,#10B981,#F59E0B)]', className)} aria-hidden />;
}
