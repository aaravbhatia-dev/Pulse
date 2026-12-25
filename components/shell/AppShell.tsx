'use client';

import { MotionConfig, motion } from 'framer-motion';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RingsClosedCelebration } from '@/components/RingsClosedCelebration';
import { ShareRingsModal } from '@/components/ShareRingsModal';
import { OnboardingFlow } from '@/components/onboarding/OnboardingFlow';
import { SpotlightTour, type SpotlightEnd } from '@/components/onboarding/SpotlightTour';
import { AmbientProvider } from '@/components/train/AmbientProvider';
import { DebriefSheet } from '@/components/train/DebriefSheet';
import { RecoveryTimer } from '@/components/train/RecoveryTimer';
import { ZenFocus } from '@/components/train/ZenFocus';
import { ToastProvider } from '@/components/ui/Toast';
import { VitalsCheckIn } from '@/components/wellness/VitalsCheckIn';
import { countVisit, DISCOVERY_KEYS, readKey, writeKey } from '@/lib/discovery';
import { DURATION, EASE_STANDARD } from '@/lib/motion';
import { readPendingJoin, rememberPendingJoin } from '@/lib/invites';
import { useNotificationFeed } from '@/lib/notifications';
import { useInstallPrompt } from '@/lib/pwa';
import { CURRENT_RELEASE } from '@/lib/releases';
import { StudyFitProvider, useStudyFit } from '@/lib/state/studyfit-store';
import { SquadProvider } from '@/lib/state/squad-store';
import { rememberSpotlight, rememberTour, spotlightSeen, TOUR, tourSeen } from '@/lib/tour';
import { Dock, Sidebar } from './Navigation';
import { ResumeCard } from './ResumeCard';
import { SettingsSheet } from './SettingsSheet';
import { ShellContext, type ShellApi, type SpotlightSpec } from './ShellContext';
import { DemoBanner, InstallPrimer, NotificationsSheet, WhatsNewSheet } from './ShellSheets';
import { Splash } from './Splash';
import { TabBackdrop } from './TabBackdrop';
import { WellnessNudge } from '@/components/wellness/WellnessNudge';

function ShellFrame({ children }: { children: ReactNode }) {
  const { status, data, active, debrief, actions, mode, userId } = useStudyFit();
  useNotificationFeed(mode, status === 'ready' ? userId : null);
  const router = useRouter();
  const pathname = usePathname();
  const { canInstall, installed, ios } = useInstallPrompt();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [spotlight, setSpotlight] = useState<SpotlightSpec | null>(null);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const onboarded = Boolean(data?.profile.onboarded);
  const sessionCount = data?.sessions.length ?? 0;
  const wasOnboarded = useRef<boolean | null>(null);
  const sessionsAtLoad = useRef<number | null>(null);
  const busy = Boolean(active || debrief);
  const uiState = data?.profile.uiState;
  // Read inside stable callbacks (showSpotlight) without re-creating the shell API.
  const live = useRef({ busy, tourOpen, uiState, spotlight });
  live.current = { busy, tourOpen, uiState, spotlight };

  useEffect(() => {
    if (status === 'signed-out') {
      rememberPendingJoin(pathname);
      router.replace('/login');
    }
  }, [status, router, pathname]);

  // Back from signing in with a squad or friend invite pending: finish it.
  useEffect(() => {
    if (status !== 'ready') return;
    const invite = readPendingJoin();
    if (invite && pathname !== invite) router.replace(invite);
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    if (status === 'ready') countVisit();
  }, [status]);

  // The spotlight tour flows straight out of setup onto Today. It also runs once for a brand-new
  // account that never saw it (setup finished on another visit), but never during a session.
  useEffect(() => {
    if (status !== 'ready') return;
    const justFinishedSetup = wasOnboarded.current === false && onboarded;
    wasOnboarded.current = onboarded;
    if (!onboarded || busy) return;
    const brandNew = sessionCount === 0 && !tourSeen(uiState);
    if (!justFinishedSetup && !brandNew) return;
    writeKey(DISCOVERY_KEYS.welcomeSeen, '1');
    writeKey(DISCOVERY_KEYS.releaseSeen, CURRENT_RELEASE.version); // new students get the tour, not "what's new"
    const id = window.setTimeout(() => setTourOpen(true), 650);
    return () => window.clearTimeout(id);
    // Runs when setup completes or the account first loads, not on every change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, onboarded]);

  // Returning students see "What's new" once per version, never mid-session or over the tour.
  useEffect(() => {
    if (status !== 'ready' || !onboarded || busy || tourOpen) return;
    if (readKey(DISCOVERY_KEYS.releaseSeen) === CURRENT_RELEASE.version) return;
    writeKey(DISCOVERY_KEYS.welcomeSeen, '1');
    const id = window.setTimeout(() => setWhatsNewOpen(true), 900);
    return () => window.clearTimeout(id);
  }, [status, onboarded, busy, tourOpen]);

  // The install primer waits for a moment of value: right after a session is saved in this
  // visit, once the student has two or more. Never on launch, and only where installing works.
  useEffect(() => {
    if (status !== 'ready') return;
    if (sessionsAtLoad.current === null) {
      sessionsAtLoad.current = sessionCount;
      return;
    }
    if (busy || installed || !(canInstall || ios) || whatsNewOpen || tourOpen) return;
    if (sessionCount < 2 || sessionCount <= sessionsAtLoad.current) return;
    if (readKey(DISCOVERY_KEYS.installPrimerDismissed) === '1') return;
    const id = window.setTimeout(() => setInstallOpen(true), 2500);
    return () => window.clearTimeout(id);
  }, [status, busy, installed, canInstall, ios, sessionCount, whatsNewOpen, tourOpen]);

  const api = useMemo<ShellApi>(
    () => ({
      openSettings: () => setSettingsOpen(true),
      openCheckIn: () => setCheckInOpen(true),
      openTour: () => {
        setSettingsOpen(false);
        setWhatsNewOpen(false);
        setSpotlight(null);
        setTourOpen(true);
      },
      showSpotlight: (next) => {
        const now = live.current;
        if (now.busy || now.tourOpen || now.spotlight || spotlightSeen(next.id, now.uiState)) return;
        setSpotlight(next);
      },
      openShare: () => setShareOpen(true),
      openNotifications: () => setNotificationsOpen(true),
      openInstall: () => setInstallOpen(true),
    }),
    [],
  );

  // Finished or skipped, the tour is done: Settings → Help → Replay tour brings it back.
  const endTour = (end: SpotlightEnd) => {
    setTourOpen(false);
    const at = new Date().toISOString();
    rememberTour(at);
    actions.saveUiState({ tourSeenAt: at });
    if (end === 'done') writeKey(DISCOVERY_KEYS.welcomeSeen, '1');
  };

  const endSpotlight = () => {
    if (!spotlight) return;
    rememberSpotlight(spotlight.id);
    const seen = uiState?.spotlights ?? [];
    if (!seen.includes(spotlight.id)) actions.saveUiState({ spotlights: [...seen, spotlight.id].slice(-40) });
    setSpotlight(null);
  };

  if (status === 'signed-out') return <Splash label="Taking you to sign in" />;
  if (status !== 'ready' || !data) return <Splash />;
  if (!data.profile.onboarded) return <OnboardingFlow />;

  const zen = Boolean(active);

  return (
    <ShellContext.Provider value={api}>
      <div className="print:hidden">
        <Sidebar hidden={zen} />
      </div>
      <main className="relative isolate min-h-dvh lg:pl-64 print:pl-0" aria-hidden={zen ? true : undefined}>
        <TabBackdrop />
        <motion.div
          key={pathname}
          initial={{ opacity: 0, x: 6 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: DURATION.base, ease: EASE_STANDARD }}
          className="mx-auto w-full max-w-6xl px-4 pb-36 pt-[env(safe-area-inset-top)] sm:px-6 lg:px-10 lg:pb-16"
        >
          <div className="print:hidden">
            <DemoBanner />
          </div>
          {children}
        </motion.div>
      </main>
      <div className="print:hidden">
        <Dock hidden={zen} />
      </div>
      <ZenFocus />
      <DebriefSheet />
      <RecoveryTimer />
      <VitalsCheckIn open={checkInOpen} onClose={() => setCheckInOpen(false)} />
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ShareRingsModal open={shareOpen} onClose={() => setShareOpen(false)} />
      <RingsClosedCelebration onShare={() => setShareOpen(true)} />
      <NotificationsSheet open={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
      <WhatsNewSheet open={whatsNewOpen && !zen} onClose={() => setWhatsNewOpen(false)} />
      <InstallPrimer open={installOpen && !zen} onClose={() => setInstallOpen(false)} />
      <ResumeCard hidden={busy || tourOpen || Boolean(spotlight)} />
      <WellnessNudge hidden={busy || tourOpen || Boolean(spotlight) || settingsOpen || checkInOpen} />
      <SpotlightTour open={tourOpen && !busy} stops={TOUR} finishRoute="/today" onClose={endTour} />
      <SpotlightTour
        open={Boolean(spotlight) && !busy && !tourOpen}
        stops={spotlight ? [{ id: spotlight.id, target: spotlight.target, title: spotlight.title, body: spotlight.body }] : []}
        finishLabel="Got it"
        onClose={endSpotlight}
      />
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
