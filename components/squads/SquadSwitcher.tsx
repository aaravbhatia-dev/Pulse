'use client';

import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';
import { SPRING } from '@/lib/motion';
import type { Squad } from '@/lib/types';

const SQUAD_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#FF5A36', '#8B5CF6'];

function squadColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return SQUAD_COLORS[h % SQUAD_COLORS.length];
}

/** Phase 8D: one chip per squad. Tap to switch; the star marks the main squad. */
export function SquadSwitcher({
  squads,
  activeId,
  primaryId,
  onSelect,
}: {
  squads: Squad[];
  activeId: string | null;
  primaryId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Your squads">
      {squads.map((squad) => {
        const active = squad.id === activeId;
        const color = squadColor(squad.id);
        return (
          <button
            key={squad.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(squad.id)}
            className={cn(
              'relative flex shrink-0 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-[14px] font-semibold outline-none transition-colors focus-visible:ring-4 focus-visible:ring-focus/20',
              active ? 'border-transparent text-ink' : 'border-hairline bg-surface text-muted hover:text-ink',
            )}
          >
            {active ? <motion.span layoutId="squad-switcher-pill" transition={SPRING.snappy} className="absolute inset-0 rounded-full bg-elevated ring-1 ring-hairline-strong" aria-hidden /> : null}
            <span className="relative grid size-7 place-items-center rounded-full text-[12px] font-bold text-[#09090B]" style={{ backgroundColor: color }} aria-hidden>
              {squad.name.trim().charAt(0).toUpperCase() || 'S'}
            </span>
            <span className="relative max-w-[10rem] truncate">{squad.name}</span>
            {squad.id === primaryId ? <Star className="relative size-3.5 fill-wellness text-wellness" aria-label="Main squad" /> : null}
          </button>
        );
      })}
    </div>
  );
}
