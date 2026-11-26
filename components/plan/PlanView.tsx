'use client';

import { BookOpen, CalendarDays, NotebookPen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Segmented } from '@/components/ui/Segmented';
import { CycleTestPlanner } from './CycleTestPlanner';
import { ExamScheduleManager } from './ExamScheduleManager';
import { SyllabusTracker } from './SyllabusTracker';

type PlanTab = 'cycle' | 'exams' | 'syllabus';

export function PlanView() {
  const [tab, setTab] = useState<PlanTab>('cycle');

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('tab');
    if (value === 'cycle' || value === 'exams' || value === 'syllabus') setTab(value);
  }, []);

  return (
    <>
      <PageHeader eyebrow="Cycle tests, exams & syllabus" title="Plan" />
      <div className="mx-auto max-w-3xl">
        <Segmented
          className="mb-5"
          ariaLabel="Planner"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'cycle', label: 'Cycle Tests', icon: NotebookPen },
            { value: 'exams', label: 'Exams', icon: CalendarDays },
            { value: 'syllabus', label: 'Syllabus', icon: BookOpen },
          ]}
        />
        {tab === 'cycle' ? <CycleTestPlanner /> : null}
        {tab === 'exams' ? <ExamScheduleManager /> : null}
        {tab === 'syllabus' ? <SyllabusTracker /> : null}
      </div>
    </>
  );
}
