'use client';

import { MotionConfig, motion } from 'framer-motion';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FeatureTour, isTourCompleted } from '@/components/FeatureTour';
import { RingsClosedCelebration } from '@/components/RingsClosedCelebration';
import { ShareRingsModal } from '@/components/ShareRingsModal';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';
import { AmbientProvider } from '@/components/train/AmbientProvider';
import { DebriefSheet } from '@/components/train/DebriefSheet';
import { RecoveryTimer } from '@/components/train/RecoveryTimer';
import { ZenFocus } from '@/components/train/ZenFocus';
import { ToastProvider } from '@/components/ui/Toast';
import { VitalsCheckIn } from '@/components/wellness/VitalsCheckIn';
import { StudyFitProvider, useStudyFit } from '@/lib/state/studyfit-store';
import { SquadProvider } from '@/lib/state/squad-store';
import { Dock, Sidebar } from './Navigation';
import { SettingsSheet } from './SettingsSheet';
import { ShellContext, type ShellApi } from './ShellContext';
import { Splash } from './Splash';

function ShellFrame({ children }: { children: ReactNode }) {
  const { status, data, active } = useStudyFit();
  const router = useRouter();
  const pathname = usePathname();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const onboarded = Boolean(data?.profile.onboarded);

  useEffect(() => {
    if (status === 'signed-out') router.replace('/login');
  }, [status, router]);

  // First visit after onboarding (or after updating to StudyFit): show the feature tour once.
  useEffect(() => {
    if (status !== 'ready' || !onboarded || active || isTourCompleted()) return;
    const id = window.setTimeout(() => setTourOpen(true), 700);
    return () => window.clearTimeout(id);
    // Only re-check when onboarding finishes or the app becomes ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, onboarded]);

  const api = useMemo<ShellApi>(
    () => ({
      openSettings: () => setSettingsOpen(true),
      openCheckIn: () => setCheckInOpen(true),
      openTour: () => {
        setSettingsOpen(false);
        setTourOpen(true);
      },
      openShare: () => setShareOpen(true),
    }),
    [],
  );

  if (status === 'signed-out') return <Splash label="Taking you to sign in" />;
  if (status !== 'ready' || !data) return <Splash />;
  if (!data.profile.onboarded) return <OnboardingWizard />;

  const zen = Boolean(active);

  return (
    <ShellContext.Provider value={api}>
      <Sidebar hidden={zen} />
      <main className="min-h-dvh lg:pl-64" aria-hidden={zen ? true : undefined}>
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full max-w-6xl px-4 pb-36 pt-[env(safe-area-inset-top)] sm:px-6 lg:px-10 lg:pb-16"
        >
          {children}
        </motion.div>
      </main>
      <Dock hidden={zen} />
      <ZenFocus />
      <DebriefSheet />
      <RecoveryTimer />
      <VitalsCheckIn open={checkInOpen} onClose={() => setCheckInOpen(false)} />
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ShareRingsModal open={shareOpen} onClose={() => setShareOpen(false)} />
      <RingsClosedCelebration onShare={() => setShareOpen(true)} />
      <FeatureTour open={tourOpen && !active} onClose={() => setTourOpen(false)} />
    </ShellContext.Provider>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <StudyFitProvider>
          <SquadProvider>
            <AmbientProvider>
              <ShellFrame>{children}</ShellFrame>
            </AmbientProvider>
          </SquadProvider>
        </StudyFitProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
