/** Release notes for the "What's new" sheet: up to three highlights per version, newest first. */
export interface ReleaseHighlight {
  /** lucide-react icon name rendered by the sheet. */
  icon: 'ShieldCheck' | 'Download' | 'Mail' | 'Sparkles' | 'LayoutGrid' | 'Bell' | 'BookOpen' | 'Layers' | 'Users';
  title: string;
  body: string;
}

export interface Release {
  version: string;
  date: string;
  highlights: ReleaseHighlight[];
}

export const RELEASES: Release[] = [
  {
    version: '2.1',
    date: '2026-12-21',
    highlights: [
      { icon: 'Bell', title: 'Water and sleep reminders', body: 'Gentle nudges to drink water and wind down on time. Set them in Progress → Wellness.' },
      { icon: 'BookOpen', title: 'Every science topic', body: 'Physics, Chemistry and Biology now have practice questions for the whole syllabus.' },
      { icon: 'Sparkles', title: 'Biology and Chemistry Match Sims', body: 'Full exam-style papers, timed like the real thing.' },
    ],
  },
  {
    version: '2.0',
    date: '2026-12-08',
    highlights: [
      { icon: 'Layers', title: 'Flashcards', body: 'Starter decks for every subject, your own decks, and Flip, Write and Match modes.' },
      { icon: 'Users', title: 'Live squad quiz', body: 'Host a 10-question quiz for your squad. Faster right answers score more.' },
      { icon: 'Bell', title: 'Notifications', body: 'Streak rescues, review nudges, countdowns and kudos, with quiet hours.' },
    ],
  },
  {
    version: '1.4',
    date: '2026-12-02',
    highlights: [
      { icon: 'Layers', title: 'Training, rebuilt', body: 'Warm-Up, Drill and Match Sim now come with exam-style questions, marked for you.' },
      { icon: 'BookOpen', title: 'Papers 2, 4 and 6', body: 'Match Sims follow the real paper: timing, structure and an estimated grade.' },
      { icon: 'Sparkles', title: 'A debrief that fills itself', body: 'Your marks suggest the confidence and where marks slipped. Wrong answers come back to Redo.' },
    ],
  },
  {
    version: '1.2',
    date: '2026-12-01',
    highlights: [
      { icon: 'LayoutGrid', title: 'A calmer layout', body: 'Today, Practice, Plan, Progress and Squads: one question per tab.' },
      { icon: 'ShieldCheck', title: 'Fair leaderboards', body: 'Study time and squad milestones are now checked by the server.' },
      { icon: 'Download', title: 'Your data, your call', body: 'Download or delete your data any time in Settings.' },
    ],
  },
];

export const CURRENT_RELEASE: Release = RELEASES[0];
