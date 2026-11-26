'use client';

import { PageHeader } from '@/components/shell/PageHeader';
import { formatLongDate, greeting } from '@/lib/dates';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { RecoveryBanner, TaperBanner } from './Banners';
import { ConsistencyHeatmap } from './ConsistencyHeatmap';
import { CountdownStrip } from './CountdownStrip';
import { HeroRingsCard } from './HeroRingsCard';
import { TrainingQueue } from './TrainingQueue';

export function TodayView() {
  const { data, metrics } = useStudyFitData();
  const firstName = data.profile.displayName.split(' ')[0] || 'there';
  return (
    <>
      <PageHeader eyebrow={`${formatLongDate(metrics.today)}`} title={`${greeting(metrics.now)}, ${firstName}`} />
      <div className="space-y-4">
        <TaperBanner />
        <RecoveryBanner />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <HeroRingsCard />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <CountdownStrip />
          </div>
          <div className="min-w-0 lg:col-span-7">
            <TrainingQueue />
          </div>
          <div className="min-w-0 lg:col-span-5">
            <ConsistencyHeatmap />
          </div>
        </div>
      </div>
    </>
  );
}
