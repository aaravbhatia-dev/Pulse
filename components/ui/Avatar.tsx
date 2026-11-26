import { cn, initials } from '@/lib/cn';

export function Avatar({
  name,
  color,
  size = 36,
  live = false,
  className,
}: {
  name: string;
  color: string;
  size?: number;
  live?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn('relative inline-grid shrink-0 place-items-center rounded-full font-semibold text-white', live && 'animate-live', className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.36)),
        background: `linear-gradient(140deg, ${color}, ${color}B3)`,
        boxShadow: live ? undefined : 'inset 0 0 0 1px rgba(255,255,255,0.12)',
      }}
      aria-hidden
    >
      {initials(name)}
      {live ? (
        <span
          className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 bg-brand"
          style={{ borderColor: 'var(--surface)' }}
        />
      ) : null}
    </span>
  );
}
