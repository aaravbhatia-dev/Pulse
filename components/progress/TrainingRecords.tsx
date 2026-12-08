'use client';

import { History, Trophy } from 'lucide-react';
import { useMemo } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { RagPill } from '@/components/ui/Chip';
import { ProgressBar } from '@/components/ui/Progress';
import { SubjectDot } from '@/components/ui/SubjectBadge';
import { MODES } from '@/lib/constants';
import { timeAgo } from '@/lib/dates';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { SUBJECTS, topicLabel } from '@/lib/syllabus';
import type { SubjectCode } from '@/lib/types';

/** Best past-paper score per subject, from debriefs. */
export function PersonalRecordsCard() {
  const { data, metrics } = useStudyFitData();
  const subjects = data.profile.subjects.length > 0 ? data.profile.subjects : (['0580'] as SubjectCode[]);
  const records = metrics.records;
  return (
          <Card>
            <CardHeader icon={Trophy} iconColor="#10B981" eyebrow="Past-paper personal records" title="PR Board" />
            {Object.keys(records).length === 0 ? (
              <p className="text-sm text-muted">Log a past-paper score in your next debrief to set your first PR.</p>
            ) : (
              <ul className="space-y-3">
                {subjects
                  .filter((code) => records[code])
                  .map((code) => {
                    const record = records[code]!;
                    return (
                      <li key={code}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="flex items-center gap-2 text-ink">
                            <SubjectDot subject={code} />
                            {SUBJECTS[code].short} <span className="tabular-nums text-faint">{code}</span>
                          </span>
                          <span className="tabular-nums text-muted">
                            last {record.last}% · <span className="font-semibold text-ink">{record.best}%</span>
                          </span>
                        </div>
                        <ProgressBar value={record.best / 100} color="#10B981" className="mt-2" height={4} label={`${SUBJECTS[code].short} PR`} />
                      </li>
                    );
                  })}
              </ul>
            )}
          </Card>
  );
}

/** The latest six sessions with their debrief rating. */
export function RecentSessionsCard() {
  const { data, metrics } = useStudyFitData();
  const recentSessions = useMemo(() => [...data.sessions].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, 6), [data.sessions]);
  return (
          <Card>
            <CardHeader icon={History} iconColor="#A1A1AA" eyebrow="Latest training" title="Recent sessions" />
            {recentSessions.length === 0 ? (
              <p className="text-sm text-muted">Your sessions will appear here.</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {recentSessions.map((session) => (
                  <li key={session.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <SubjectDot subject={session.subject} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-ink">{topicLabel(session.topicId)}</p>
                      <p className="text-[12px] tabular-nums text-muted">
                        {MODES[session.intensity].label} · {session.actualMinutes}m · {timeAgo(session.endedAt, metrics.now)}
                        {session.paperScore != null ? ` · ${session.paperScore}%` : ''}
                      </p>
                    </div>
                    <RagPill rag={session.confidence} size="sm" label={session.confidence ? undefined : 'No debrief'} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
  );
}
