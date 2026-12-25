'use client';

import { usePathname } from 'next/navigation';

type Tab = 'today' | 'training' | 'learning' | 'plan' | 'progress' | 'squads';

function tabFor(pathname: string | null): Tab | null {
  const first = pathname?.split('/')[1] ?? '';
  return first === 'today' || first === 'training' || first === 'learning' || first === 'plan' || first === 'progress' || first === 'squads' ? first : null;
}

/** Two soft hues per tab, from the ring palette, so each tab has its own light. */
const HUES: Record<Tab, [string, string]> = {
  today: ['#3B82F6', '#F59E0B'],
  training: ['#3B82F6', '#FF5A36'],
  learning: ['#A78BFA', '#3B82F6'],
  plan: ['#10B981', '#3B82F6'],
  progress: ['#10B981', '#F59E0B'],
  squads: ['#FF5A36', '#10B981'],
};

/**
 * Phase 8C page backdrop for the five tabs, behind every card:
 *  1. a faint graph-paper grid (the exam notebook),
 *  2. two soft hues in the tab's ring colours.
 */
export function TabBackdrop() {
  const tab = tabFor(usePathname());
  if (!tab) return null;
  const [a, b] = HUES[tab];

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden print:hidden lg:left-64">
      <div
        className="motif-graph-paper"
        style={{ maskImage: 'linear-gradient(to bottom, black, rgba(0,0,0,0.35))', WebkitMaskImage: 'linear-gradient(to bottom, black, rgba(0,0,0,0.35))' }}
      />
      <div className="absolute -left-40 -top-40 size-[560px] rounded-full opacity-[0.16] dark:opacity-[0.2]" style={{ background: `radial-gradient(circle, ${a} 0%, transparent 68%)` }} />
      <div className="absolute -bottom-48 -right-40 size-[560px] rounded-full opacity-[0.1] dark:opacity-[0.14]" style={{ background: `radial-gradient(circle, ${b} 0%, transparent 68%)` }} />
    </div>
  );
}
