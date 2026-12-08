'use client';

import { BookOpen, Flame, HeartPulse, Target, TrendingUp, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AnimatedNumber } from '@/components/motion/primitives';
import { SyllabusTracker } from '@/components/plan/SyllabusTracker';
import { PageHeader } from '@/components/shell/PageHeader';
import { ConsistencyHeatmap } from '@/components/today/ConsistencyHeatmap';
import { Card, CardHeader } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/Progress';
import { Segmented } from '@/components/ui/Segmented';
import { WellnessPanel } from '@/components/wellness/WellnessView';
import { MARK_LOSS_TAGS } from '@/lib/constants';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { PersonalRecordsCard, RecentSessionsCard } from './TrainingRecords';
import { WeakSpotCoach } from './WeakSpotCoach';

type View = 'overview' | 'syllabus' | 'wellness';
const VIEWS: View[] = ['overview', 'syllabus', 'wellness'];

/** Progress: how you're doing — rings history, syllabus map, results and wellness trends. */
export function ProgressView() {
  const [view, setView] = useState<View>('overview');

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('view') as View | null;
    if (value && VIEWS.includes(value)) setView(value);
  }, []);

  const change = (next: View) => {
    setView(next);
    window.history.replaceState(null, '', next === 'overview' ? '/progress' : `/progress?view=${next}`);
  };

  return (
    <>
      <PageHeader eyebrow="How you’re doing" title="Progress" />
      <Segmented
        className="mb-5 max-w-md"
        ariaLabel="Progress view"
        value={view}
        onChange={change}
        options={[
          { value: 'overview', label: 'Overview', icon: TrendingUp },
          { value: 'syllabus', label: 'Syllabus', icon: BookOpen },
          { value: 'wellness', label: 'Wellness', icon: HeartPulse },
        ]}
      />
      {view === 'overview' ? <Overview /> : null}
      {view === 'syllabus' ? (
        <div className="mx-auto max-w-3xl">
          <SyllabusTracker />
        </div>
      ) : null}
      {view === 'wellness' ? <WellnessPanel /> : null}
    </>
  );
}

function Overview() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="min-w-0 space-y-4 lg:col-span-7">
        <WeeklySummaryCard />
        <ConsistencyHeatmap />
        <RecentSessionsCard />
      </div>
      <div className="min-w-0 space-y-4 lg:col-span-5">
        <WeakSpotCoach />
        <WeakSpotsCard />
        <PersonalRecordsCard />
      </div>
    </div>
  );
}

function WeeklySummaryCard() {
  const { metrics } = useStudyFitData();
  const minutes = metrics.weekly.days.reduce((sum, day) => sum + day.focusMinutes, 0);
  const stats = [
    { label: 'Weekly XP', value: metrics.weekly.xp, icon: Zap, color: '#FF5A36' },
    { label: 'Focus minutes', value: minutes, icon: Target, color: '#3B82F6' },
    { label: 'Day streak', value: metrics.streak, icon: Flame, color: '#F59E0B' },
  ];
  return (
    <Card>
      <CardHeader eyebrow="This week" title={`${metrics.weekly.ringClosurePct}% of rings closed`} />
      <div className="grid grid-cols-3 gap-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="rounded-2xl bg-fill p-3">
              <Icon className="size-4" style={{ color: stat.color }} aria-hidden />
              <p className="mt-2 font-display text-[22px] font-semibold leading-none text-ink">
                <AnimatedNumber value={stat.value} fromZero />
              </p>
              <p className="mt-1 text-[12px] text-muted">{stat.label}</p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** What keeps losing you marks, and the topics that need you most. */
function WeakSpotsCard() {
  const { data } = useStudyFitData();
  const { tags } = useMemo(() => {
    const counts: Record<string, number> = {};
    const rows = Object.values(data.mastery);
    for (const row of rows) {
      for (const [tag, count] of Object.entries(row.errorTags ?? {})) counts[tag] = (counts[tag] ?? 0) + (count ?? 0);
    }
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    const tagRows = MARK_LOSS_TAGS.map((tag) => ({ ...tag, count: counts[tag.id] ?? 0, share: total > 0 ? (counts[tag.id] ?? 0) / total : 0 }))
      .filter((tag) => tag.count > 0)
      .sort((a, b) => b.count - a.count);
    return { tags: tagRows };
  }, [data.mastery]);

  return (
    <Card>
      <CardHeader eyebrow="Lost marks" title="Where marks slip" />
      {tags.length === 0 ? (
        <p className="text-[14px] leading-relaxed text-muted">Tag lost marks in your debriefs (or let question sessions tag them for you) and the patterns show up here.</p>
      ) : (
        <div className="space-y-5">
          {tags.length > 0 ? (
            <ul className="space-y-3">
              {tags.map((tag) => (
                <li key={tag.id}>
                  <div className="flex items-baseline justify-between gap-2 text-[14px]">
                    <span className="text-ink">{tag.label}</span>
                    <span className="tabular-nums text-muted">{tag.count}×</span>
                  </div>
                  <ProgressBar value={tag.share} color="#FF5A36" className="mt-1.5" height={4} label={`${tag.label} share of lost marks`} />
                  <p className="mt-1 text-[12px] text-faint">{tag.tip}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </Card>
  );
}
