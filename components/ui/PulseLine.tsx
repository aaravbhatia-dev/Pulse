/** Phase 8C pulse line (gym): a thin heartbeat wave, for wellness-adjacent surfaces only. */
export function PulseLine({ color = '#F59E0B', className }: { color?: string; className?: string }) {
  return (
    <svg viewBox="0 0 120 24" fill="none" className={className} aria-hidden>
      <path d="M0 12h34l6-9 8 18 7-14 5 5h60" stroke={color} strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
