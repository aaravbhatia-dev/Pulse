import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy',
  description: 'What StudyFit stores, why, who can see it, and how to download or delete it.',
};

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: 'What StudyFit stores',
    body: [
      'Your school email address (to sign you in) and the profile you set up: display name, avatar colour, subjects, exam series and daily goal.',
      'What you log while studying: sessions (subject, topic, minutes, debrief ratings, paper scores), revision plans, exam dates and topic confidence.',
      'Daily check-ins you choose to fill in: sleep, stress, water, mood and recovery breaks.',
      'Squad activity: squads you join, milestones you share and kudos you give.',
    ],
  },
  {
    title: 'Why',
    body: [
      'Only to run StudyFit for you: your rings, streaks, plans, reminders and squads. Nothing is sold, and there are no ads.',
    ],
  },
  {
    title: 'Who can see it',
    body: [
      'You. Your sessions, check-ins, plans and confidence ratings are private to your account, enforced by the database itself (row-level security).',
      'Squadmates you join can see your display name, avatar, the milestones you share and your weekly leaderboard totals. They never see your raw sessions or check-ins.',
      'The app’s administrators can see anonymous usage totals (for example, how many students opened the app this week), never your individual data in the app.',
    ],
  },
  {
    title: 'Measuring what helps',
    body: [
      'StudyFit counts a few product events (such as “opened the app” or “finished a session”) once per day under a scrambled ID, with no content. Page views are counted without cookies. There are no third-party trackers.',
    ],
  },
  {
    title: 'Where it’s kept',
    body: [
      'Your data is stored with Supabase (database and sign-in, hosted in the Tokyo region) and the app is served by Vercel. Both encrypt data in transit.',
    ],
  },
  {
    title: 'How long',
    body: [
      'Until you delete your account. Usage counts older than about 13 months are removed automatically.',
    ],
  },
  {
    title: 'Your controls',
    body: [
      'Settings → Privacy & data → Download my data gives you everything StudyFit stores about you as a file.',
      'Settings → Privacy & data → Delete my account removes your account and all of its data after 7 days. You can change your mind during those 7 days.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main className="min-h-dvh bg-canvas px-5 py-12 text-ink">
      <article className="mx-auto max-w-2xl">
        <p className="text-[13px] font-medium text-muted">StudyFit</p>
        <h1 className="mt-1 font-display text-[34px] font-semibold leading-tight tracking-tight">Privacy</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          StudyFit is a revision app for Cambridge IGCSE students at Podar International School. This page explains, in plain language,
          what it stores and how you stay in control.
        </p>
        <div className="mt-10 space-y-8">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h2 className="font-display text-[17px] font-semibold">{section.title}</h2>
              <ul className="mt-3 space-y-2">
                {section.body.map((line) => (
                  <li key={line} className="text-[15px] leading-relaxed text-muted">
                    {line}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p className="mt-12 border-t border-hairline pt-6 text-[13px] leading-relaxed text-faint">
          StudyFit is a student project and is not affiliated with Cambridge University Press &amp; Assessment. Questions about your data?
          Ask the app’s administrator at school.
        </p>
        <Link href="/today" className="mt-6 inline-flex h-10 items-center rounded-xl bg-ink px-4 text-sm font-medium text-canvas transition hover:opacity-90">
          Back to StudyFit
        </Link>
      </article>
    </main>
  );
}
