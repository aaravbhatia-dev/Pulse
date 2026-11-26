import type { LucideIcon } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Card({ className, children, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn('relative rounded-[1.75rem] border border-hairline bg-surface p-5 sm:p-6', className)}
      {...props}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  eyebrow,
  title,
  icon: Icon,
  iconColor,
  action,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  icon?: LucideIcon;
  iconColor?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('mb-4 flex items-start justify-between gap-3', className)}>
      <div className="flex min-w-0 items-center gap-3">
        {Icon ? (
          <span
            className="grid size-9 shrink-0 place-items-center rounded-xl"
            style={{ backgroundColor: `${iconColor ?? '#3B82F6'}1F`, color: iconColor ?? '#3B82F6' }}
          >
            <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />
          </span>
        ) : null}
        <div className="min-w-0">
          {eyebrow ? <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">{eyebrow}</p> : null}
          <h2 className="truncate text-[17px] font-semibold text-ink">{title}</h2>
        </div>
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </header>
  );
}
