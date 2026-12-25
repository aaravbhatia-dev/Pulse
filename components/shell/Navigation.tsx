'use client';

import { motion } from 'framer-motion';
import { Activity, CalendarDays, Dumbbell, Flame, GraduationCap, Moon, Settings, Sun, TrendingUp, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MiniRings } from '@/components/rings/ActivityRings';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';
import { useStudyFit, useMetrics } from '@/lib/state/studyfit-store';
import { useSquads } from '@/lib/state/squad-store';
import { useShell } from './ShellContext';

/** Six tabs, one question each: do now · train · learn · what's coming · how I'm doing · friends. */
export const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/today', label: 'Today', icon: Activity },
  { href: '/training', label: 'Training', icon: Dumbbell },
  { href: '/learning', label: 'Learning', icon: GraduationCap },
  { href: '/plan', label: 'Plan', icon: CalendarDays },
  { href: '/progress', label: 'Progress', icon: TrendingUp },
  { href: '/squads', label: 'Squads', icon: Users },
];

const spring = { type: 'spring', stiffness: 520, damping: 38 } as const;

/** Mobile: frosted-glass bottom dock with a spring-physics active pill. */
export function Dock({ hidden }: { hidden: boolean }) {
  const pathname = usePathname();
  const { studyingCount } = useSquads();
  return (
    <motion.nav
      aria-label="Primary"
      initial={false}
      animate={{ opacity: hidden ? 0 : 1, y: hidden ? 28 : 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn('fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-40 lg:hidden', hidden && 'pointer-events-none')}
    >
      <div className="mx-auto flex max-w-md items-stretch rounded-[26px] border border-hairline bg-dock p-1.5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.75)] backdrop-blur-xl backdrop-saturate-150">
        {TABS.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              data-tour={`nav-${tab.label.toLowerCase()}`}
              className="relative flex flex-1 flex-col items-center gap-0.5 rounded-[20px] py-2 outline-none"
            >
              {active ? <motion.span layoutId="dock-pill" className="absolute inset-0 rounded-[20px] bg-ink/[0.09]" transition={spring} /> : null}
              <motion.span whileTap={{ scale: 0.86 }} className="relative">
                <Icon className={cn('size-[22px] transition-colors', active ? 'text-ink' : 'text-muted')} strokeWidth={active ? 2.4 : 2} aria-hidden />
                {tab.href === '/squads' && studyingCount > 0 ? (
                  <span className="absolute -right-1.5 -top-1 size-2.5 rounded-full border-2 border-[var(--elevated)] bg-brand" aria-hidden />
                ) : null}
              </motion.span>
              <span className={cn('relative text-[10.5px] font-medium transition-colors', active ? 'text-ink' : 'text-muted')}>{tab.label}</span>
              {tab.href === '/squads' && studyingCount > 0 ? <span className="sr-only">, {studyingCount} squadmates studying</span> : null}
            </Link>
          );
        })}
      </div>
    </motion.nav>
  );
}

/** Desktop: fixed sidebar with brand, spring indicator, weekly stats and quick controls. */
export function Sidebar({ hidden }: { hidden: boolean }) {
  const pathname = usePathname();
  const { data, mode, actions } = useStudyFit();
  const metrics = useMetrics();
  const { studyingCount } = useSquads();
  const { openSettings } = useShell();
  if (!data) return null;
  const theme = data.profile.theme;
  const stats = metrics?.todayStats;

  return (
    <motion.aside
      initial={false}
      animate={{ opacity: hidden ? 0 : 1, x: hidden ? -16 : 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn('fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-hairline bg-canvas px-4 pb-5 pt-7 lg:flex', hidden && 'pointer-events-none')}
    >
      <Link href="/today" className="flex items-center gap-2.5 px-2">
        <MiniRings focus={0.82} syllabus={0.7} wellness={0.88} size={30} />
        <span className="type-sport text-[22px] text-ink">StudyFit</span>
        {mode === 'demo' ? <span className="ml-auto rounded-full bg-ink/[0.07] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">Demo</span> : null}
      </Link>

      <nav aria-label="Primary" className="mt-8 space-y-1">
        {TABS.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              data-tour={`nav-${tab.label.toLowerCase()}`}
              className={cn('relative flex h-11 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition-colors', active ? 'text-ink' : 'text-muted hover:text-ink')}
            >
              {active ? <motion.span layoutId="sidebar-pill" className="absolute inset-0 rounded-xl border border-hairline bg-surface" transition={spring} /> : null}
              <Icon className="relative size-[18px]" strokeWidth={active ? 2.4 : 2} aria-hidden />
              <span className="relative">{tab.label}</span>
              {tab.href === '/squads' && studyingCount > 0 ? (
                <span className="relative ml-auto inline-flex items-center gap-1 rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-brand">
                  <span className="size-1.5 animate-pulse rounded-full bg-brand" aria-hidden />
                  <span aria-hidden>{studyingCount}</span>
                  <span className="sr-only">, {studyingCount} squadmates studying</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3">
        {metrics && stats ? (
          <div className="rounded-2xl border border-hairline bg-surface p-3.5">
            <div className="flex items-center gap-3">
              <MiniRings focus={stats.focusPct} syllabus={stats.syllabusPct} wellness={stats.wellnessPct} size={42} />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Weekly XP</p>
                <p className="text-lg font-semibold leading-tight tabular-nums text-ink">{metrics.weekly.xp.toLocaleString()}</p>
              </div>
              <span className="ml-auto inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-ink" aria-label={`${metrics.streak}-day streak`}>
                <Flame className="size-4 text-brand" strokeWidth={2.4} aria-hidden />
                {metrics.streak}
              </span>
            </div>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <button type="button" onClick={openSettings} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 text-left transition hover:bg-ink/[0.05]">
            <Avatar name={data.profile.displayName || 'You'} color={data.profile.avatarColor} size={32} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-ink">{data.profile.displayName || 'You'}</span>
              <span className="block text-[11px] text-muted">Settings</span>
            </span>
            <Settings className="ml-auto size-4 shrink-0 text-faint" aria-hidden />
          </button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => actions.updateProfile({ theme: theme === 'dark' ? 'light' : 'dark' })}
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-hairline bg-fill text-muted transition hover:text-ink"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </motion.button>
        </div>
      </div>
    </motion.aside>
  );
}
