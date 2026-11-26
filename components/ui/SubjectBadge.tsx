import { SUBJECTS } from '@/lib/syllabus';
import { cn } from '@/lib/cn';
import type { SubjectCode } from '@/lib/types';

/** Subject identity is carried by the colored dot; text always uses ink tokens. */
export function SubjectBadge({ subject, withCode = true, className }: { subject: SubjectCode; withCode?: boolean; className?: string }) {
  const meta = SUBJECTS[subject];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-hairline bg-fill px-2 py-0.5 text-[11px] font-medium text-muted',
        className,
      )}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
      <span className="text-ink/90">{meta.short}</span>
      {withCode ? <span className="tabular-nums text-faint">{meta.code}</span> : null}
    </span>
  );
}

export function SubjectDot({ subject, size = 8 }: { subject: SubjectCode; size?: number }) {
  return (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, backgroundColor: SUBJECTS[subject].color }}
      aria-hidden
    />
  );
}
