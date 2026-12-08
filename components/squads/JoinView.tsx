'use client';

import { Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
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
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center px-6 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-mastery/15 text-mastery">
        <Users className="size-8" aria-hidden />
      </span>
      <h1 className="type-title mt-6 text-[40px] text-ink">Squad invite</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        StudyFit squads see who’s studying live, trade kudos and race a weekly leaderboard. Code <span className="font-semibold tracking-[0.15em] text-ink">{code}</span>
      </p>
      {mode === 'demo' ? (
        <p className="mt-6 rounded-2xl border border-hairline bg-surface p-4 text-[14px] text-muted">You’re exploring the demo. Sign in with your school email to join real squads.</p>
      ) : state === 'error' ? (
        <>
          <p className="mt-6 text-[14px] text-rag-red">{message}</p>
          <Button variant="secondary" className="mt-4" onClick={() => router.replace('/squads')}>
            Go to Squads
          </Button>
        </>
      ) : (
        <Button variant="brand" size="lg" className="mt-8 w-full" disabled={state === 'joining' || !squads.ready} onClick={() => void join()}>
          {state === 'joining' || !squads.ready ? 'Joining…' : 'Join squad'}
        </Button>
      )}
    </div>
  );
}
