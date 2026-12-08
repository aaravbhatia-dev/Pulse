'use client';

import { useState } from 'react';
import { INTENSITY_COLOR } from '@/components/today/TrainingQueue';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field, Select } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Slider } from '@/components/ui/Slider';
import { INTENSITY_ORDER, MODES } from '@/lib/constants';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { CHAPTERS, SUBJECTS, subjectTopics } from '@/lib/syllabus';
import type { Intensity, SubjectCode, TopicMastery } from '@/lib/types';

/** The weakest topic (red, then amber), else the first: a sensible default for timer sessions. */
export function defaultTopic(subject: SubjectCode, mastery: Record<string, TopicMastery>): string {
  const topics = subjectTopics(subject);
  const weak = topics.find((t) => mastery[t.id]?.rag === 'red') ?? topics.find((t) => mastery[t.id]?.rag === 'amber');
  return (weak ?? topics[0]).id;
}

function TopicSelect({ subject, value, onChange, allowMixed }: { subject: SubjectCode; value: string; onChange: (v: string) => void; allowMixed: boolean }) {
  const { data } = useStudyFitData();
  return (
    <Select value={value} onChange={(event) => onChange(event.target.value)} aria-label="Sub-topic">
      {allowMixed ? <option value="">Mixed topics · full paper</option> : null}
      {CHAPTERS[subject].map((chapter) => (
        <optgroup key={chapter.id} label={`${chapter.number}. ${chapter.title}`}>
          {chapter.topics.map((topic) => {
            const rag = data.mastery[topic.id]?.rag;
            return (
              <option key={topic.id} value={topic.id}>
                {topic.number} {topic.title}
                {rag ? ` · ${rag === 'red' ? 'Red' : rag === 'amber' ? 'Amber' : 'Green'}` : ''}
              </option>
            );
          })}
        </optgroup>
      ))}
    </Select>
  );
}

/** Log a session studied away from the timer, then debrief it. */
export function LogSessionSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, actions } = useStudyFitData();
  const subjects = data.profile.subjects;
  const [subject, setSubject] = useState<SubjectCode>(subjects[0] ?? '0580');
  const [topicId, setTopicId] = useState(() => defaultTopic(subjects[0] ?? '0580', data.mastery));
  const [intensity, setIntensity] = useState<Intensity>('drill');
  const [minutes, setMinutes] = useState(45);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Log an offline session"
      description="Studied without the timer? Log it and debrief so your rings stay honest."
      footer={
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            onClose();
            actions.logManualSession({ subject, topicId: topicId || null, intensity, minutes });
          }}
        >
          Continue to debrief
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Subject">
          <div className="flex flex-wrap gap-2">
            {subjects.map((code) => (
              <Chip key={code} selected={code === subject} color={SUBJECTS[code].color} onClick={() => { setSubject(code); setTopicId(defaultTopic(code, data.mastery)); }}>
                {SUBJECTS[code].short}
              </Chip>
            ))}
          </div>
        </Field>
        <Field label="Topic">
          <TopicSelect subject={subject} value={topicId} onChange={setTopicId} allowMixed />
        </Field>
        <Field label="Session type">
          <div className="flex flex-wrap gap-2">
            {INTENSITY_ORDER.map((mode) => (
              <Chip key={mode} selected={mode === intensity} color={INTENSITY_COLOR[mode]} onClick={() => setIntensity(mode)}>
                {MODES[mode].label}
              </Chip>
            ))}
          </div>
        </Field>
        <Field label={<span className="tabular-nums">Minutes studied · {minutes}</span>}>
          <Slider value={minutes} min={5} max={240} step={5} onChange={setMinutes} ariaLabel="Minutes studied" />
        </Field>
      </div>
    </Sheet>
  );
}

