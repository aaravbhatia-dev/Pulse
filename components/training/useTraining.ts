'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { useToast } from '@/components/ui/Toast';
import { primeAudio } from '@/hooks/useAmbientSound';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { isFlagOn } from '@/lib/flags';
import { buildTopicDrill } from '@/lib/qbank/drills';
import { freshProgress, saveSet } from '@/lib/qbank/session';
import { createSet, type SetMode } from '@/lib/qbank/sets';
import { getBank, listAttempts } from '@/lib/qbank/source';
import type { QuestionAttempt, QuestionDoc, Tier } from '@/lib/qbank/types';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { trackEvent } from '@/lib/track';
import type { Intensity, SubjectCode } from '@/lib/types';

const TIER_KEY = 'studyfit_qbank_tier_v1';

export function readTier(): Tier {
  try {
    return window.localStorage.getItem(TIER_KEY) === 'core' ? 'core' : 'extended';
  } catch {
    return 'extended';
  }
}

export function writeTier(tier: Tier): void {
  try {
    window.localStorage.setItem(TIER_KEY, tier);
  } catch {
    // not remembered
  }
}

/** "45 min", "1 h 15 min", "2 h". */
export function formatMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** Questions recently answered, so new sets prefer fresh ones. */
export function recentIds(attempts: readonly QuestionAttempt[], days = 7): Set<string> {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  return new Set(attempts.filter((a) => a.at >= cutoff).map((a) => a.questionId));
}

/** Question content is on for everyone unless the questionBank flag is switched off. */
export function useQuestionsEnabled(): boolean {
  const { mode, userId } = useStudyFit();
  const admin = useIsAdmin(userId, mode === 'cloud');
  return isFlagOn('questionBank', { admin, demo: mode === 'demo' });
}

export interface QuestionSessionInput {
  subject: SubjectCode;
  setMode: SetMode;
  intensity: Intensity;
  title: string;
  label: string;
  questions: readonly QuestionDoc[];
  minutes: number;
  focusLock?: boolean;
  topicIds?: string[];
  tier?: Tier;
  paperCode?: string;
  seeds?: number[];
  taskId?: string | null;
}

/** Starting sessions from Training, Up Next and weak spots: one place, one behaviour. */
export function useTraining() {
  const { mode, actions } = useStudyFit();
  const toast = useToast();
  const router = useRouter();

  /** Runs a question set on the session engine. Must be called from a tap (Focus Lock needs it). */
  const startQuestions = useCallback(
    (input: QuestionSessionInput): boolean => {
      if (input.questions.length === 0) {
        toast('No questions match that yet.', 'default');
        return false;
      }
      const set = createSet({
        mode: input.setMode,
        subject: input.subject,
        title: input.title,
        questions: input.questions,
        topicIds: input.topicIds,
        tier: input.tier,
        minutes: input.minutes,
        paperCode: input.paperCode,
        seeds: input.seeds,
      });
      saveSet({ set, progress: freshProgress() });
      actions.startSession({
        subject: input.subject,
        topicId: set.topicIds.length === 1 ? set.topicIds[0] : null,
        intensity: input.intensity,
        minutes: set.minutes,
        title: input.title,
        focusLock: input.focusLock,
        taskId: input.taskId ?? null,
        content: { kind: 'questions', setId: set.id, label: input.label },
      });
      trackEvent(input.setMode === 'mock' ? 'mock_paper' : input.setMode === 'worksheet' ? 'worksheet' : input.setMode === 'quick' ? 'quiz' : 'question_set');
      return true;
    },
    [actions, toast],
  );

  /** A plain focus timer ("Just focus"). */
  const startFocus = useCallback(
    (input: { subject: SubjectCode; topicId: string | null; intensity: Intensity; minutes: number; title?: string; focusLock?: boolean; taskId?: string | null }) =>
      actions.startSession({ ...input, taskId: input.taskId ?? null }),
    [actions],
  );

  /**
   * Up Next, the queue, cycle-test tasks and weak spots: a workout always means questions. A topic
   * with StudyFit questions starts a Drill (or Warm-Up) on it; any other opens Training on that
   * topic, which says the questions are coming soon and offers the focus timer instead.
   */
  const startTopic = useCallback(
    async (input: { subject: SubjectCode; topicId: string | null; intensity: Intensity; minutes: number; title: string; taskId?: string | null; questions: boolean }) => {
      primeAudio(); // before any await, so iOS still counts the tap and unlocks the completion chime
      if (input.questions) {
        try {
          const [bank, attempts] = await Promise.all([getBank(mode, input.subject), listAttempts(mode, input.subject).catch(() => [] as QuestionAttempt[])]);
          const topicId = input.topicId;
          const plan = topicId ? buildTopicDrill(bank, { topicId, tier: readTier(), recent: recentIds(attempts), targetMinutes: input.minutes }) : null;
          if (topicId && plan && plan.questions.length > 0) {
            startQuestions({
              subject: input.subject,
              setMode: 'topic',
              intensity: input.intensity,
              title: input.title,
              label: input.intensity === 'warmup' ? 'Warm-Up' : 'Drill',
              questions: plan.questions,
              minutes: input.minutes,
              topicIds: [topicId],
              tier: readTier(),
              taskId: input.taskId,
            });
            return;
          }
        } catch {
          // Questions unreachable (offline): Training shows what can be done.
        }
      }
      const params = new URLSearchParams({ subject: input.subject, mode: input.topicId ? 'drill' : input.intensity });
      if (input.topicId) params.set('topic', input.topicId);
      router.push(`/training?${params.toString()}`);
    },
    [mode, router, startQuestions],
  );

  return { startQuestions, startFocus, startTopic };
}
