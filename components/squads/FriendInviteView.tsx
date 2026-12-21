'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { InviteHero } from './InviteHero';
import { getFriendService } from '@/lib/friends';
import { clearPendingJoin } from '@/lib/invites';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

/** /friend/<code>: a personal friend link. Signed in, it sends the request in one tap;
 *  signed out, the shell remembers the link and comes back here after sign-in. */
export function FriendInviteView({ code }: { code: string }) {
  const { mode, userId, status } = useStudyFit();
  const router = useRouter();
  const toast = useToast();
  const service = useMemo(() => (userId ? getFriendService({ mode, userId, supabase: getSupabaseBrowserClient() }) : null), [mode, userId]);
  const [state, setState] = useState<'idle' | 'sending' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const started = useRef(false);

  const send = async () => {
    if (!service) return;
    setState('sending');
    try {
      const result = await service.sendRequest(code);
      clearPendingJoin();
      toast(result === 'accepted' ? 'You’re now friends' : 'Friend request sent', 'success');
      router.replace('/squads');
    } catch (error) {
      clearPendingJoin();
      setState('error');
      setMessage(error instanceof Error ? error.message : 'That friend link didn’t work.');
    }
  };

  // Arriving from the sign-in round trip: send without a second tap.
  useEffect(() => {
    if (started.current || status !== 'ready' || mode !== 'cloud' || !service) return;
    started.current = true;
    void send();
    // send reads current state; run once when ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, mode, service]);

  return (
    <InviteHero chip="Friend invite" title="Add me on StudyFit" body="Friends see each other’s streak and when they’ve trained, and trade kudos. Never marks or weak topics.">
      {mode === 'demo' ? (
        <p className="rounded-2xl border border-hairline bg-surface p-4 text-[14px] text-muted">You’re exploring the demo. Sign in with your school email to add real friends.</p>
      ) : state === 'error' ? (
        <div className="flex flex-col items-center gap-3 sm:items-start">
          <p className="text-[14px] text-rag-red">{message}</p>
          <Button variant="secondary" onClick={() => router.replace('/squads')}>
            Go to Squads
          </Button>
        </div>
      ) : (
        <Button variant="brand" size="lg" className="w-full rounded-full sm:w-auto" disabled={state === 'sending' || !service} onClick={() => void send()}>
          {state === 'sending' ? 'Sending…' : 'Add friend'}
        </Button>
      )}
    </InviteHero>
  );
}
