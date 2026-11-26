'use client';

import { LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { useSquads } from '@/lib/state/squad-store';

export function CreateSquadSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createSquad } = useSquads();
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setError(null);
    }
  }, [open]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const squad = await createSquad(name);
      toast(`“${squad.name}” created. Invite code ${squad.inviteCode}`, 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the squad.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Create a squad"
      description="A private group for your friends. You’ll get a 6-character invite code to share."
      footer={
        <Button variant="primary" className="w-full" disabled={name.trim().length < 2 || busy} onClick={submit} icon={busy ? LoaderCircle : undefined}>
          Create squad
        </Button>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim().length >= 2 && !busy) submit();
        }}
      >
        <Field label="Squad name" hint="Something your friends will recognise.">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Study Owls" maxLength={40} data-autofocus />
        </Field>
        {error ? <p className="mt-3 text-[13px] text-red-500">{error}</p> : null}
      </form>
    </Sheet>
  );
}

export function JoinSquadSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { joinSquad } = useSquads();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCode('');
      setError(null);
    }
  }, [open]);

  const valid = /^[A-Z0-9]{6}$/.test(code);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const squad = await joinSquad(code);
      toast(`You joined “${squad.name}”.`, 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No squad found for that invite code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Join a squad"
      description="Enter the 6-character code a friend shared with you."
      footer={
        <Button variant="primary" className="w-full" disabled={!valid || busy} onClick={submit}>
          Join squad
        </Button>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !busy) submit();
        }}
      >
        <Field label="Invite code">
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            placeholder="ABC123"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="h-14 text-center font-mono text-2xl tracking-[0.4em] tabular-nums"
            data-autofocus
          />
        </Field>
        {error ? <p className="mt-3 text-[13px] text-red-500">{error}</p> : null}
      </form>
    </Sheet>
  );
}
