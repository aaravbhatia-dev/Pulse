'use client';

import type { LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from './Button';

/** Two-tap destructive action: first tap arms it, second tap (within 3s) confirms. */
export function ConfirmButton({
  label,
  confirmLabel = 'Tap again to confirm',
  onConfirm,
  icon,
  size = 'sm',
  className,
}: {
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  icon?: LucideIcon;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(id);
  }, [armed]);
  return (
    <Button
      variant={armed ? 'danger' : 'ghost'}
      size={size}
      icon={icon}
      className={className}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
