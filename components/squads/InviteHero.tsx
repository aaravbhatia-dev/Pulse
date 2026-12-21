import type { ReactNode } from 'react';
import { MiniRings } from '@/components/rings/ActivityRings';
import { PulseLine } from '@/components/ui/PulseLine';

/**
 * Phase 8C invite card (matches the FINAL invite template): aurora glow, graph-paper
 * grid, the rings, a status chip, headline and one action, with a faint pulse line.
 * Used by the squad (/join) and friend (/friend) invite pages.
 */
export function InviteHero({ chip, title, body, children }: { chip: string; title: string; body: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-xl items-center px-4 py-8">
      <div className="relative w-full overflow-hidden rounded-[1.75rem] border border-hairline bg-canvas p-7 sm:p-9">
        <div className="motif-aurora" aria-hidden />
        <div className="motif-graph-paper" aria-hidden />
        <div className="relative z-10 flex flex-col items-center gap-6 text-center sm:flex-row sm:items-center sm:text-left">
          <div className="shrink-0">
            <MiniRings focus={1} syllabus={1} wellness={1} size={120} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col items-center gap-3 sm:items-start">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-elevated px-3 py-1 text-[12px] font-semibold text-ink">
              <span className="size-[7px] rounded-full bg-mastery" aria-hidden />
              {chip}
            </span>
            <h1 className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.01em] text-ink">{title}</h1>
            <div className="max-w-sm text-[14px] leading-relaxed text-muted">{body}</div>
            <div className="mt-1 w-full sm:w-auto">{children}</div>
          </div>
        </div>
        <PulseLine className="pointer-events-none absolute bottom-3.5 right-8 h-5 w-48 opacity-35" />
      </div>
    </div>
  );
}
