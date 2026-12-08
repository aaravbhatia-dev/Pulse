'use client';

import { useEffect } from 'react';
import { WeakSpotCoach } from '@/components/progress/WeakSpotCoach';
import { PageHeader } from '@/components/shell/PageHeader';
import { useShell } from '@/components/shell/ShellContext';
import { formatLongDate, greeting } from '@/lib/dates';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { RecoveryBanner, TaperBanner } from './Banners';
import { CheckInCard } from './CheckInCard';
import { CountdownStrip } from './CountdownStrip';
import { GetStartedCard } from './GetStartedCard';
import { HeroRingsCard } from './HeroRingsCard';
import { TrainingQueue } from './TrainingQueue';
import { UpNextCard } from './UpNextCard';
import { WeeklyRecapCard } from './WeeklyRecapCard';

/** Today: "What should I do right now?" Rings, one Up Next session, the check-in, the plan. */
export function TodayView() {
  const { data, metrics } = useStudyFitData();
  const { openCheckIn } = useShell();
  const firstName = data.profile.displayName.split(' ')[0] || 'there';

  // Home Screen shortcut and old /wellness?checkin=1 links open the check-in.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('checkin') === '1') openCheckIn();
  }, [openCheckIn]);

  return (
    <>
      <PageHeader eyebrow={formatLongDate(metrics.today)} title={`${greeting(metrics.now)}, ${firstName}`} />
      <div className="space-y-4">
        <TaperBanner />
        <RecoveryBanner />
        <GetStartedCard />
        <WeeklyRecapCard />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <div data-tour="rings" className="rounded-[1.75rem]">
              <HeroRingsCard />
            </div>
          </div>
          <div className="min-w-0 space-y-4 lg:col-span-5">
            <UpNextCard />
            <CheckInCard />
          </div>
          <div className="min-w-0 lg:col-span-7">
            <TrainingQueue />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <div className="space-y-4">
              <CountdownStrip limit={1} />
              <WeakSpotCoach compact />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
