'use client';

import { Copy, LogIn, LogOut, Plus, Share2, Users } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { ANTI_BURNOUT_CAP } from '@/lib/constants';
import { onSquadInvite, type SquadInvitePayload } from '@/lib/emailNotifications';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { useSquads } from '@/lib/state/squad-store';
import { ActivityFeed } from './ActivityFeed';
import { Leaderboard } from './Leaderboard';
import { PresenceBar } from './PresenceBar';
import { CreateSquadSheet, JoinSquadSheet } from './SquadSheets';

export function SquadsView() {
  const squads = useSquads();
  const { mode, data, email } = useStudyFit();
  const toast = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const squad = squads.activeSquad;

  const notifyInvite = (channel: SquadInvitePayload['channel']) => {
    if (!squad || !data) return;
    onSquadInvite(
      {
        inviter: { userId: data.profile.id, email, displayName: data.profile.displayName || 'A friend' },
        squad: { id: squad.id, name: squad.name, inviteCode: squad.inviteCode },
        channel,
        inviteeEmail: null,
      },
      mode,
    );
  };

  const share = async () => {
    if (!squad) return;
    const text = `Join my StudyFit squad “${squad.name}” with invite code ${squad.inviteCode}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Join my StudyFit squad', text });
        notifyInvite('share_sheet');
        return;
      }
      await navigator.clipboard.writeText(squad.inviteCode);
      notifyInvite('clipboard');
      toast(`Invite code ${squad.inviteCode} copied`, 'success');
    } catch {
      // Share sheet dismissed: nothing to do.
    }
  };

  const copy = async () => {
    if (!squad) return;
    try {
      await navigator.clipboard.writeText(squad.inviteCode);
      notifyInvite('clipboard');
      toast(`Invite code ${squad.inviteCode} copied`, 'success');
    } catch {
      toast(`Invite code: ${squad.inviteCode}`, 'default');
    }
  };

  return (
    <>
      <PageHeader eyebrow="Train together, recover together" title="Squads" />
      {!squads.ready ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`h-40 animate-pulse rounded-[1.75rem] bg-surface ${i === 0 ? 'lg:col-span-12' : i === 1 ? 'lg:col-span-7' : 'lg:col-span-5'}`} />
          ))}
        </div>
      ) : squads.squads.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Train with your friends"
          body={`Create a private squad or join one with an invite code. See who’s studying live, trade kudos and compete on a leaderboard that caps XP at ${ANTI_BURNOUT_CAP} on burnout days.`}
          action={
            <>
              <Button variant="brand" icon={Plus} onClick={() => setCreateOpen(true)}>
                Create a squad
              </Button>
              <Button variant="secondary" icon={LogIn} onClick={() => setJoinOpen(true)}>
                Join with code
              </Button>
            </>
          }
        />
      ) : squad ? (
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                {squads.squads.length > 1 ? (
                  <Select value={squad.id} onChange={(e) => squads.selectSquad(e.target.value)} aria-label="Choose squad" className="max-w-xs font-semibold">
                    {squads.squads.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <h2 className="truncate text-xl font-semibold text-ink">{squad.name}</h2>
                )}
                <p className="mt-1 text-[12px] text-muted">
                  {squads.leaderboard.length} member{squads.leaderboard.length === 1 ? '' : 's'}
                  {mode === 'demo' ? ' · demo squad' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={copy}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-hairline bg-fill px-3 font-mono text-[15px] font-semibold tracking-[0.2em] text-ink transition hover:bg-ink/[0.06]"
                aria-label={`Copy invite code ${squad.inviteCode}`}
              >
                {squad.inviteCode}
                <Copy className="size-3.5 text-muted" aria-hidden />
              </button>
              <Button variant="secondary" size="icon" icon={Share2} aria-label="Share invite" onClick={share} />
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-hairline pt-3">
              <Button size="sm" variant="ghost" icon={Plus} onClick={() => setCreateOpen(true)}>
                New squad
              </Button>
              <Button size="sm" variant="ghost" icon={LogIn} onClick={() => setJoinOpen(true)}>
                Join with code
              </Button>
              <span className="flex-1" />
              <ConfirmButton
                label="Leave"
                icon={LogOut}
                confirmLabel="Leave squad?"
                onConfirm={() => {
                  squads
                    .leaveSquad(squad.id)
                    .then(() => toast(`You left “${squad.name}”.`, 'default'))
                    .catch((err: unknown) => toast(err instanceof Error ? err.message : 'Could not leave the squad.', 'error'));
                }}
              />
            </div>
          </Card>
          <PresenceBar />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              <Leaderboard />
            </div>
            <div className="min-w-0 lg:col-span-5">
              <ActivityFeed />
            </div>
          </div>
        </div>
      ) : null}
      <CreateSquadSheet open={createOpen} onClose={() => setCreateOpen(false)} />
      <JoinSquadSheet open={joinOpen} onClose={() => setJoinOpen(false)} />
    </>
  );
}
