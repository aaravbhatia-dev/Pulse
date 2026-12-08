'use client';

import { UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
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
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center px-6 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-mastery/15 text-mastery">
        <UserPlus className="size-8" aria-hidden />
      </span>
      <h1 className="type-title mt-6 text-[40px] text-ink">Friend invite</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">Friends on StudyFit see each other’s streak and when they’ve trained, and trade kudos. Never marks or weak topics.</p>
      {mode === 'demo' ? (
        <p className="mt-6 rounded-2xl border border-hairline bg-surface p-4 text-[14px] text-muted">You’re exploring the demo. Sign in with your school email to add real friends.</p>
      ) : state === 'error' ? (
        <>
          <p className="mt-6 text-[14px] text-rag-red">{message}</p>
          <Button variant="secondary" className="mt-4" onClick={() => router.replace('/squads')}>
            Go to Squads
          </Button>
        </>
      ) : (
        <Button variant="brand" size="lg" className="mt-8 w-full" disabled={state === 'sending' || !service} onClick={() => void send()}>
          {state === 'sending' ? 'Sending…' : 'Add friend'}
        </Button>
      )}
    </div>
  );
}
