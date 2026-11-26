// Public Supabase configuration. NEXT_PUBLIC_* values are inlined at build time.

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** True when real Supabase credentials are present; otherwise StudyFit runs in local demo mode. */
export const isSupabaseConfigured =
  /^https?:\/\/.+/.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20 && !SUPABASE_URL.includes('your-project');

export const ALLOWED_EMAIL_DOMAINS: string[] = (process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAINS ?? '')
  .split(',')
  .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
  .filter(Boolean);

export const PRIVATE_REALTIME = process.env.NEXT_PUBLIC_SUPABASE_PRIVATE_REALTIME === 'true';

export function isAllowedEmail(email: string): boolean {
  if (ALLOWED_EMAIL_DOMAINS.length === 0) return true;
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  return ALLOWED_EMAIL_DOMAINS.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}
