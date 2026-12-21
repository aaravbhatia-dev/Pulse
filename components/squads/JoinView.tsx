'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { InviteHero } from './InviteHero';
import { clearPendingJoin } from '@/lib/invites';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { useSquads } from '@/lib/state/squad-store';

/** /join/<code>: the squad invite link. Signed in, it joins in one tap; signed out, the shell
 *  remembers the code, sends you to sign in, then brings you straight back here. */
export function JoinView({ code }: { code: string }) {
  const { mode } = useStudyFit();
  const squads = useSquads();
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<'idle' | 'joining' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const started = useRef(false);
  const already = squads.squads.find((s) => s.inviteCode.toUpperCase() === code);

  const join = async () => {
    setState('joining');
    try {
      const squad = await squads.joinSquad(code);
      clearPendingJoin();
      toast(`You joined “${squad.name}”`, 'success');
      router.replace('/squads');
    } catch (error) {
      clearPendingJoin();
      setState('error');
      setMessage(error instanceof Error ? error.message : 'That invite didn’t work.');
    }
  };

  // Arriving from the sign-in round trip: join without a second tap.
  useEffect(() => {
    if (started.current || !squads.ready || mode !== 'cloud') return;
    started.current = true;
    if (already) {
      clearPendingJoin();
      router.replace('/squads');
    } else {
      void join();
    }
    // join reads current state; run once when squads are ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [squads.ready, mode]);

  return (
    <InviteHero
      chip="Squad invite"
      title="Join my StudyFit squad"
      body={
        <>
          See who’s studying live, trade kudos and race a weekly leaderboard. Code <span className="font-semibold tracking-[0.15em] text-ink">{code}</span>
        </>
      }
    >
      {mode === 'demo' ? (
        <p className="rounded-2xl border border-hairline bg-surface p-4 text-[14px] text-muted">You’re exploring the demo. Sign in with your school email to join real squads.</p>
      ) : state === 'error' ? (
        <div className="flex flex-col items-center gap-3 sm:items-start">
          <p className="text-[14px] text-rag-red">{message}</p>
          <Button variant="secondary" onClick={() => router.replace('/squads')}>
            Go to Squads
          </Button>
        </div>
      ) : (
        <Button variant="brand" size="lg" className="w-full rounded-full sm:w-auto" disabled={state === 'joining' || !squads.ready} onClick={() => void join()}>
          {state === 'joining' || !squads.ready ? 'Joining…' : 'Join squad'}
        </Button>
      )}
    </InviteHero>
  );
}
