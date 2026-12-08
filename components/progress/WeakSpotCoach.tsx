'use client';

import { Crosshair, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useQuestionsEnabled, useTraining } from '@/components/training/useTraining';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { SubjectDot } from '@/components/ui/SubjectBadge';
import { rankWeakSpots } from '@/lib/coach';
import { listAttempts } from '@/lib/qbank/source';
import type { QuestionAttempt } from '@/lib/qbank/types';
import { useStudyFit, useStudyFitData } from '@/lib/state/studyfit-store';
import { topicLabel } from '@/lib/syllabus';

/** The three topics that need you most, each one tap from a targeted Drill. */
export function WeakSpotCoach({ compact }: { compact?: boolean }) {
  const { data, metrics } = useStudyFitData();
  const { mode } = useStudyFit();
  const questions = useQuestionsEnabled();
  const { startTopic } = useTraining();
  const [attempts, setAttempts] = useState<QuestionAttempt[]>([]);
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    if (!questions) return;
    listAttempts(mode).then(setAttempts).catch(() => undefined);
  }, [mode, questions]);

  const spots = useMemo(
    () => rankWeakSpots({ subjects: data.profile.subjects, mastery: data.mastery, sessions: data.sessions, attempts, today: metrics.today }),
    [attempts, data.mastery, data.profile.subjects, data.sessions, metrics.today],
  );

  if (compact && spots.length === 0) return null;

  return (
    <Card>
      <CardHeader icon={Crosshair} iconColor="#FF5A36" eyebrow="Weak-spot coach" title={spots.length > 0 ? 'Where to aim next' : 'No weak spots yet'} />
      {spots.length === 0 ? (
        <p className="text-[14px] leading-relaxed text-muted">Rate topics in your syllabus map, tag lost marks in debriefs and practise questions. Your three weakest topics will show up here.</p>
      ) : (
        <ol className="divide-y divide-hairline">
          {spots.map((spot, i) => (
            <li key={spot.topicId} className="flex items-center gap-3 py-2.5">
              <span className="type-score w-6 text-[22px] text-faint">{i + 1}</span>
              <SubjectDot subject={spot.subject} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-ink">{topicLabel(spot.topicId)}</span>
                <span className="block truncate text-[12px] text-muted">{spot.reasons.slice(0, 2).join(' · ') || 'Needs a rep'}</span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                icon={Play}
                disabled={starting !== null}
                aria-label={`Drill ${topicLabel(spot.topicId)}`}
                onClick={() => {
                  setStarting(spot.topicId);
                  void startTopic({ subject: spot.subject, topicId: spot.topicId, intensity: 'drill', minutes: 45, title: topicLabel(spot.topicId), questions }).finally(() => setStarting(null));
                }}
              >
                Drill
              </Button>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
