'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, KeyRound, LoaderCircle, Mail, MailCheck, RotateCcw, Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ActivityRings, RING_STYLES } from '@/components/rings/ActivityRings';
import { Sparkles as SparkleDots, TrackLanes } from '@/components/ui/Motifs';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { STORAGE_KEYS } from '@/lib/constants';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { ALLOWED_EMAIL_DOMAINS, isAllowedEmail, isSupabaseConfigured } from '@/lib/supabase/config';

type Phase = 'email' | 'sent';

/** Seconds before another link can be requested (Supabase rate-limits repeat emails). */
const RESEND_SECONDS = 60;

function enterDemo() {
  try {
    window.localStorage.setItem(STORAGE_KEYS.mode, 'demo');
  } catch {
    // Storage blocked: demo still boots when Supabase is not configured.
  }
  window.location.assign('/today');
}

function schoolDomainsText(): string {
  return ALLOWED_EMAIL_DOMAINS.length > 0 ? ALLOWED_EMAIL_DOMAINS.map((d) => `@${d}`).join(' or ') : 'school';
}

/** Plain-language versions of the Supabase Auth errors students actually hit. */
function signInErrorMessage(message: string, usedAccessCode: boolean): string {
  if (/database error/i.test(message)) {
    // The sign-up gate (school domain or access code) rejected the new account.
    return usedAccessCode
      ? "That access code isn't valid or has run out. Check it with your teacher, or use your school email."
      : `StudyFit is only for ${schoolDomainsText()} emails. Have an access code from your teacher? Enter it below.`;
  }
  if (/rate limit|too many/i.test(message)) {
    return 'Too many sign-in emails were sent just now. Wait a minute, then try again.';
  }
  return message;
}

export function LoginScreen() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('email');
  const [email, setEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [showAccess, setShowAccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error') === 'link') {
      setError('That sign-in link has expired, was already used, or was opened in a different browser. Request a new link and open it on this device.');
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace('/today');
    });
  }, [router]);

  const sendLink = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!isAllowedEmail(clean) && !accessCode.trim()) {
      setShowAccess(true);
      setError(`StudyFit is only for ${schoolDomainsText()} emails. Have an access code from your teacher? Enter it below.`);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: authError } = await supabase.auth.signInWithOtp({
      email: clean,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        shouldCreateUser: true,
        data: accessCode.trim() ? { access_code: accessCode.trim().toUpperCase() } : undefined,
      },
    });
    setBusy(false);
    if (authError) {
      if (/database error/i.test(authError.message)) setShowAccess(true);
      setError(signInErrorMessage(authError.message, Boolean(accessCode.trim())));
      return;
    }
    setEmail(clean);
    setPhase('sent');
    setCooldown(RESEND_SECONDS);
  };

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-canvas px-5 py-10">
      {/* Phase 8C: the loading screen's backdrop (aurora, graph paper, track lanes, sparkles). */}
      <div className="motif-aurora" aria-hidden />
      <div className="motif-graph-paper" aria-hidden />
      <TrackLanes className="-left-16 top-16 w-[340px]" />
      <SparkleDots />
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} className="relative w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          <ActivityRings
            size={112}
            rings={[
              { id: 'focus', value: 0.82, ...RING_STYLES.focus },
              { id: 'syllabus', value: 0.7, ...RING_STYLES.syllabus },
              { id: 'wellness', value: 0.9, ...RING_STYLES.wellness },
            ]}
          />
          <h1 className="type-sport mt-6 text-[40px] leading-none text-ink">
            StudyFit
          </h1>
          <p className="motif-highlighter mt-4 text-[15px] font-bold text-ink">Study like an athlete</p>
          <p className="mt-2 text-[13px] text-muted">Peak on exam day.</p>
        </div>

        <div className="mt-8 rounded-[1.75rem] border border-hairline bg-surface p-5 sm:p-6">
          {!isSupabaseConfigured ? (
            <div className="text-center">
              <p className="text-[15px] font-semibold text-ink">Demo mode</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                No Supabase keys are configured, so StudyFit runs entirely on this device with realistic sample data.
              </p>
              <Button variant="brand" size="lg" className="mt-5 w-full" iconRight={ArrowRight} onClick={enterDemo}>
                Open StudyFit
              </Button>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {phase === 'email' ? (
                <motion.form
                  key="email"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    if (!busy) sendLink();
                  }}
                  className="space-y-4"
                >
                  <Field label="School email" hint={ALLOWED_EMAIL_DOMAINS.length > 0 ? `Accepted: ${ALLOWED_EMAIL_DOMAINS.map((d) => `@${d}`).join(', ')}` : undefined}>
                    <Input type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@school.edu" />
                  </Field>
                  {showAccess ? (
                    <Field label="Access code (optional)" hint="Given by your school if you don’t have a school email.">
                      <Input value={accessCode} onChange={(e) => setAccessCode(e.target.value.toUpperCase())} placeholder="STUDYFIT-2027" autoCapitalize="characters" />
                    </Field>
                  ) : (
                    <button type="button" onClick={() => setShowAccess(true)} className="flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-ink">
                      <KeyRound className="size-3.5" aria-hidden /> I have an access code
                    </button>
                  )}
                  <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy} icon={busy ? LoaderCircle : Mail}>
                    Email me a sign-in link
                  </Button>
                </motion.form>
              ) : (
                <motion.div
                  key="sent"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  className="text-center"
                  role="status"
                  aria-live="polite"
                >
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                    className="mx-auto grid size-14 place-items-center rounded-full bg-mastery/15"
                  >
                    <MailCheck className="size-7 text-mastery" strokeWidth={2.2} aria-hidden />
                  </motion.span>
                  <h2 className="mt-4 text-[19px] font-semibold text-ink">Sign-in link sent</h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                    We emailed a sign-in link to <span className="font-medium text-ink">{email}</span>. Open the email and tap <span className="font-medium text-ink">Sign in</span> to continue.
                  </p>
                  <ul className="mt-4 space-y-1.5 rounded-2xl border border-hairline bg-fill p-3.5 text-left text-[12px] leading-relaxed text-muted">
                    <li>• Open the link on this device, in this browser.</li>
                    <li>• Each link works once. Request a new one if it has expired.</li>
                    <li>• Nothing yet? Check your spam or promotions folder.</li>
                  </ul>
                  <Button
                    variant="secondary"
                    size="lg"
                    className="mt-4 w-full"
                    disabled={busy || cooldown > 0}
                    icon={busy ? LoaderCircle : RotateCcw}
                    onClick={() => {
                      if (!busy && cooldown <= 0) sendLink();
                    }}
                  >
                    {cooldown > 0 ? `Resend link in ${cooldown}s` : 'Resend sign-in link'}
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhase('email');
                      setError(null);
                    }}
                    className="mt-3 w-full text-center text-[12px] font-medium text-muted hover:text-ink"
                  >
                    Use a different email
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          )}
          {error ? <p className="mt-4 rounded-xl bg-red-500/10 p-3 text-[13px] leading-relaxed text-ink">{error}</p> : null}
        </div>

        {isSupabaseConfigured ? (
          <button type="button" onClick={enterDemo} className="mx-auto mt-5 flex items-center gap-1.5 text-[13px] font-medium text-muted transition hover:text-ink">
            <Sparkles className="size-4 text-brand" aria-hidden /> Explore the demo without an account
          </button>
        ) : null}
        <a href="/privacy" className="mx-auto mt-4 block w-fit text-[12px] text-faint underline-offset-4 transition hover:text-muted hover:underline">
          Privacy: what StudyFit stores and how to delete it
        </a>
      </motion.div>
    </main>
  );
}
