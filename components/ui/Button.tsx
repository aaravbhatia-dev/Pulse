'use client';

import { motion, type HTMLMotionProps } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'brand' | 'secondary' | 'ghost' | 'danger' | 'tinted';
type Size = 'sm' | 'md' | 'lg' | 'icon';

export type ButtonProps = Omit<HTMLMotionProps<'button'>, 'children'> & {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  tint?: string;
  children?: ReactNode;
};

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-canvas hover:bg-ink/90',
  brand:
    // Dark text on brand orange: white on #FF5A36 is ~3:1 and fails WCAG AA for button text.
    'bg-brand text-[#09090B] shadow-[0_10px_30px_-10px_rgba(255,90,54,0.7)] hover:brightness-110 active:brightness-95',
  secondary: 'border border-hairline bg-fill text-ink hover:bg-ink/[0.07]',
  ghost: 'text-muted hover:bg-ink/[0.06] hover:text-ink',
  danger: 'border border-red-500/25 text-red-500 hover:bg-red-500/10 dark:text-red-400',
  tinted: 'text-white',
};

const SIZES: Record<Size, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-[13px]',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-12 gap-2 rounded-2xl px-5 text-[15px]',
  icon: 'size-10 rounded-xl',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  iconRight: IconRight,
  tint,
  className,
  children,
  style,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <motion.button
      type={type}
      whileTap={{ scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 520, damping: 30 }}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center font-medium transition-[background-color,color,filter,opacity] disabled:pointer-events-none disabled:opacity-40',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      style={variant === 'tinted' && tint ? { backgroundColor: tint, ...style } : style}
      {...props}
    >
      {Icon ? <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} strokeWidth={2.25} aria-hidden /> : null}
      {children}
      {IconRight ? <IconRight className={size === 'sm' ? 'size-3.5' : 'size-4'} strokeWidth={2.25} aria-hidden /> : null}
    </motion.button>
  );
}
