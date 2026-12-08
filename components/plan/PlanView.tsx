'use client';

import { CalendarDays, CalendarRange, NotebookPen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Segmented } from '@/components/ui/Segmented';
import { CycleTestPlanner } from './CycleTestPlanner';
import { ExamScheduleManager } from './ExamScheduleManager';
import { RevisionCalendar } from './RevisionCalendar';

type PlanTab = 'calendar' | 'cycle' | 'exams';

/** Plan: "What's coming up?" The revision calendar, cycle tests and exam dates. The syllabus map lives in Progress. */
export function PlanView() {
  const [tab, setTab] = useState<PlanTab>('calendar');

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('tab');
    if (value === 'syllabus') {
      window.location.replace('/progress?view=syllabus');
      return;
    }
    if (value === 'calendar' || value === 'cycle' || value === 'exams') setTab(value);
  }, []);

  const change = (next: PlanTab) => {
    setTab(next);
    window.history.replaceState(null, '', `/plan?tab=${next}`);
  };

  return (
    <>
      <PageHeader eyebrow="What’s coming up" title="Plan" />
      <div className="mx-auto max-w-3xl">
        <Segmented
          className="mb-5"
          ariaLabel="Planner"
          value={tab}
          onChange={change}
          options={[
            { value: 'calendar', label: 'Calendar', icon: CalendarRange },
            { value: 'cycle', label: 'Cycle tests', icon: NotebookPen },
            { value: 'exams', label: 'Exams', icon: CalendarDays },
          ]}
        />
        {tab === 'calendar' ? <RevisionCalendar /> : tab === 'cycle' ? <CycleTestPlanner /> : <ExamScheduleManager />}
      </div>
    </>
  );
}
