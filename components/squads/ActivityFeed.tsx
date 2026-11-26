'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Award, Flame, ClipboardCheck, Swords, Trophy, UserPlus, Zap, type LucideIcon } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Card, CardHeader } from '@/components/ui/Card';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/dates';
import { activityMessage } from '@/lib/squads/service';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { useSquads } from '@/lib/state/squad-store';
import type { ActivityItem, ActivityKind } from '@/lib/types';

const KIND_ICON: Record<ActivityKind, { icon: LucideIcon; color: string }> = {
  rings_closed: { icon: Award, color: '#FF5A36' },
  pr: { icon: Trophy, color: '#10B981' },
  streak: { icon: Flame, color: '#FF5A36' },
  match_sim: { icon: Swords, color: '#3B82F6' },
  cycle_test_ready: { icon: ClipboardCheck, color: '#3B82F6' },
  joined_squad: { icon: UserPlus, color: '#A855F7' },
};

function KudosButton({ item, mine }: { item: ActivityItem; mine: boolean }) {
  const { toggleKudos } = useSquads();
  const on = item.kudosByMe;
  if (mine) {
    return (
      <span className="inline-flex h-8 items-center gap-1 px-2 text-[12px] font-semibold tabular-nums text-muted" aria-label={`${item.kudosCount} kudos`}>
        <Zap className="size-3.5" aria-hidden /> {item.kudosCount}
      </span>
    );
  }
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.82 }}
      onClick={() => toggleKudos(item.id)}
      aria-pressed={on}
      aria-label={on ? 'Remove kudos' : 'Give kudos'}
      className={cn(
        'relative inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-semibold tabular-nums transition-colors',
        on ? 'border-brand/40 bg-brand/15 text-ink' : 'border-hairline bg-fill text-muted hover:text-ink',
      )}
    >
      <motion.span key={on ? 'on' : 'off'} initial={{ scale: on ? 0.4 : 1 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 12 }}>
        <Zap className={cn('size-3.5', on && 'fill-brand text-brand')} strokeWidth={2.4} aria-hidden />
      </motion.span>
      {item.kudosCount}
      <AnimatePresence>
        {on ? (
          <motion.span
            key="burst"
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-brand"
            initial={{ opacity: 0.8, scale: 1 }}
            animate={{ opacity: 0, scale: 1.6 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
          />
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
}

export function ActivityFeed() {
  const { feed, leaderboard } = useSquads();
  const { data, metrics } = useStudyFitData();
  const myId = data.profile.id;
  const people = new Map(leaderboard.map((row) => [row.userId, row]));

  return (
    <Card>
      <CardHeader icon={Zap} iconColor="#FF5A36" eyebrow="Milestones · live" title="Squad feed" />
      {feed.length === 0 ? (
        <p className="text-[13px] text-muted">No milestones yet. Close your rings or set a PR and it shows up here.</p>
      ) : (
        <ul className="space-y-1">
          <AnimatePresence initial={false}>
            {feed.map((item) => {
              const person = people.get(item.userId);
              const mine = item.userId === myId;
              const name = mine ? 'You' : person?.displayName.split(' ')[0] ?? 'A squadmate';
              const meta = KIND_ICON[item.kind] ?? KIND_ICON.pr;
              const Icon = meta.icon;
              return (
                <motion.li
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-ink/[0.03]"
                >
                  <span className="relative">
                    <Avatar name={mine ? data.profile.displayName || 'You' : person?.displayName ?? '?'} color={mine ? data.profile.avatarColor : person?.avatarColor ?? '#71717A'} size={36} />
                    <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full border-2 border-surface" style={{ backgroundColor: meta.color }}>
                      <Icon className="size-2.5 text-white" strokeWidth={3} aria-hidden />
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-snug text-ink">{activityMessage(item, name)}</p>
                    <p className="text-[11px] text-faint">{timeAgo(item.createdAt, metrics.now)}</p>
                  </div>
                  <KudosButton item={item} mine={mine} />
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Card>
  );
}
