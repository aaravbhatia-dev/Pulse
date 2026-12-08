/**
 * Feature flags. Every feature is on for everyone by default. To hide one (for example while
 * fixing it), list it in NEXT_PUBLIC_FLAGS_OFF, e.g. NEXT_PUBLIC_FLAGS_OFF="liveQuiz"; it then
 * stays visible to admins and in demo mode only. NEXT_PUBLIC_* values are inlined at build
 * time, so redeploy after changing them.
 */
export const FLAGS = ['questionBank', 'flashcards', 'notifications', 'growth', 'liveQuiz'] as const;
export type Flag = (typeof FLAGS)[number];

const HIDDEN = new Set(
  (process.env.NEXT_PUBLIC_FLAGS_OFF ?? '')
    .split(',')
    .map((flag) => flag.trim())
    .filter(Boolean),
);

export function isFlagOn(flag: Flag, viewer: { admin?: boolean; demo?: boolean } = {}): boolean {
  if (!HIDDEN.has(flag) && !HIDDEN.has('all')) return true;
  return Boolean(viewer.admin || viewer.demo);
}
