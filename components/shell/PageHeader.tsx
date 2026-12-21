'use client';

import { motion } from 'framer-motion';
import { Bell, Flame } from 'lucide-react';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { useNotifications } from '@/lib/notifications';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { useShell } from './ShellContext';

export function PageHeader({ eyebrow, title, actions }: { eyebrow: ReactNode; title: ReactNode; actions?: ReactNode }) {
  const { data, metrics } = useStudyFitData();
  const { openSettings, openNotifications } = useShell();
  const { unread } = useNotifications();
  return (
    <header className="flex items-end justify-between gap-4 pb-5 pt-3 lg:pb-7 lg:pt-9">
      <div className="min-w-0">
        <p className="truncate text-[13px] font-medium text-muted">{eyebrow}</p>
        <h1 className="mt-1.5 text-[40px] text-ink lg:text-[52px]">
          <span className="type-sport">{title}</span>
        </h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {actions}
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={openNotifications}
          className="relative grid size-9 place-items-center rounded-full border border-hairline bg-fill text-muted transition hover:text-ink"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
          title="Notifications"
        >
          <Bell className="size-4" aria-hidden />
          {unread > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[11px] font-bold leading-[18px] text-white tabular-nums">{unread > 9 ? '9+' : unread}</span>
          ) : null}
        </motion.button>
        <span
          className="inline-flex h-9 items-center gap-1 rounded-full border border-hairline bg-fill px-3 text-[13px] font-semibold tabular-nums text-ink lg:hidden"
          aria-label={`${metrics.streak}-day streak`}
        >
          <Flame className="size-4 text-brand" strokeWidth={2.4} aria-hidden />
          {metrics.streak}
        </span>
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={openSettings}
          className="rounded-full lg:hidden"
          aria-label="Open settings"
        >
          <Avatar name={data.profile.displayName || 'You'} color={data.profile.avatarColor} size={36} />
        </motion.button>
      </div>
    </header>
  );
}
