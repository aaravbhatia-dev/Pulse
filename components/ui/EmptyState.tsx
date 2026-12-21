import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  color = '#3B82F6',
  className,
}: {
  icon: LucideIcon;
  title: string;
  body: ReactNode;
  action?: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative flex flex-col items-center overflow-hidden rounded-3xl border border-dashed border-hairline-strong px-6 py-10 text-center', className)}>
      {/* Phase 8C: a faint graph-paper grid so empty screens look intentional. */}
      <div className="motif-graph-paper" aria-hidden />
      <span className="relative grid size-12 place-items-center rounded-2xl" style={{ backgroundColor: `${color}1F`, color }}>
        <Icon className="size-6" strokeWidth={2} aria-hidden />
      </span>
      <h3 className="relative mt-4 text-base font-semibold text-ink">{title}</h3>
      <p className="relative mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{body}</p>
      {action ? <div className="relative mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
