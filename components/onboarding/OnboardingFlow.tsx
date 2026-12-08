'use client';

import { useState } from 'react';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { OnboardingWizard } from './OnboardingWizard';
import { WelcomeIntro } from './Welcome';

/** First run: the welcome moment, then the three setup screens. */
export function OnboardingFlow() {
  const { mode, actions } = useStudyFit();
  const [started, setStarted] = useState(false);

  if (!started) {
    return (
      <WelcomeIntro
        onStart={() => setStarted(true)}
        // Demo visitors who already have an account can go straight to sign-in.
        onSignIn={mode === 'demo' && isSupabaseConfigured ? () => void actions.signOut() : undefined}
      />
    );
  }
  return <OnboardingWizard />;
}
