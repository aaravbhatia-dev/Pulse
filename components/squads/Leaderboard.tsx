'use client';

import { motion } from 'framer-motion';
import { Flame, ShieldCheck, Trophy } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Card, CardHeader } from '@/components/ui/Card';
import { ANTI_BURNOUT_CAP, BALANCE_MULTIPLIER, XP_PER_DEBRIEF } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { useSquads } from '@/lib/state/squad-store';

const MEDALS = ['#F5C451', '#C7CDD6', '#D59A6A'];

function RingDots({ count }: { count: number }) {
  const colors = ['#3B82F6', '#10B981', '#F59E0B'];
  return (
    <span className="inline-flex gap-1" aria-label={`${count} of 3 rings closed today`}>
      {colors.map((color, index) => (
        <span key={color} className="size-2 rounded-full" style={{ backgroundColor: index < count ? color : 'var(--track)' }} />
      ))}
    </span>
  );
}

export function Leaderboard() {
  const { leaderboard, loading } = useSquads();
  return (
    <Card>
      <CardHeader icon={Trophy} iconColor="#F5C451" eyebrow="Resets every Monday" title="Weekly leaderboard" />
      <div className={cn('-mx-2 overflow-x-auto transition-opacity', loading && leaderboard.length > 0 && 'opacity-70')}>
        <table className="w-full min-w-[420px] border-separate border-spacing-y-1 text-left">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">
              <th className="w-10 px-2 py-1 font-semibold">#</th>
              <th className="px-2 py-1 font-semibold">Athlete</th>
              <th className="px-2 py-1 text-right font-semibold">Weekly XP</th>
              <th className="px-2 py-1 text-right font-semibold">Rings</th>
              <th className="px-2 py-1 text-right font-semibold">Streak</th>
              <th className="px-2 py-1 text-right font-semibold">Today</th>
            </tr>
          </thead>
          <tbody>
            {leaderboard.map((row, index) => (
              <motion.tr
                key={row.userId}
                layout
                transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                className={cn('text-sm', row.isMe ? 'bg-focus/[0.09]' : 'bg-transparent')}
              >
                <td className="rounded-l-xl px-2 py-2.5">
                  {index < 3 ? (
                    <span className="grid size-6 place-items-center rounded-full text-[11px] font-bold text-black" style={{ backgroundColor: MEDALS[index] }}>
                      {index + 1}
                    </span>
                  ) : (
                    <span className="grid size-6 place-items-center text-[12px] font-semibold tabular-nums text-muted">{index + 1}</span>
                  )}
                </td>
                <td className="px-2 py-2.5">
                  <span className="flex items-center gap-2.5">
                    <Avatar name={row.displayName} color={row.avatarColor} size={30} />
                    <span className="truncate font-medium text-ink">
                      {row.displayName}
                      {row.isMe ? <span className="ml-1.5 rounded-full bg-focus/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-focus">You</span> : null}
                    </span>
                  </span>
                </td>
                <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-ink">{row.weeklyXp.toLocaleString()}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-muted">{row.ringClosurePct}%</td>
                <td className="px-2 py-2.5 text-right">
                  <span className="inline-flex items-center justify-end gap-1 tabular-nums text-ink">
                    <Flame className={cn('size-3.5', row.streak > 0 ? 'text-brand' : 'text-faint')} strokeWidth={2.4} aria-hidden />
                    {row.streak}
                  </span>
                </td>
                <td className="rounded-r-xl px-2 py-2.5 text-right">
                  <RingDots count={row.ringsClosedToday} />
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex gap-2.5 rounded-2xl border border-hairline bg-fill p-3.5 text-[12px] leading-relaxed text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-mastery" aria-hidden />
        <p>
          <span className="font-semibold text-ink">Anti-burnout scoring.</span> 1 XP per focus minute, +{XP_PER_DEBRIEF} per debrief, {BALANCE_MULTIPLIER}× when all 3 rings close.
          Days with the Wellness ring under 50% or under 6h sleep cap at {ANTI_BURNOUT_CAP} XP, so all-nighters never win.
        </p>
      </div>
    </Card>
  );
}
