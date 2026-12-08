'use client';

import { Check, Copy, Flame, Share2, UserPlus, X, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { getFriendService, normaliseFriendCode, type Friend } from '@/lib/friends';
import { friendLink } from '@/lib/invites';
import { activityMessage } from '@/lib/squads/service';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import type { ActivityItem } from '@/lib/types';

/** Shared hook: the friend service plus the friend list, refreshed every minute. */
export function useFriends() {
  const { mode, userId } = useStudyFit();
  const service = useMemo(() => (userId ? getFriendService({ mode, userId, supabase: getSupabaseBrowserClient() }) : null), [mode, userId]);
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);

  const refresh = useCallback(async () => {
    if (!service) return;
    try {
      const list = await service.list();
      setFriends(list);
      const ids = list.filter((f) => f.status === 'accepted').map((f) => f.userId);
      setActivity(await service.activity(ids).catch(() => []));
    } catch {
      setFriends((current) => current ?? []);
    }
  }, [service]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  return { service, friends, activity, setActivity, refresh };
}

/** Phase 8E: the friends row at the top of Squads. */
export function FriendsCard() {
  const toast = useToast();
  const { service, friends, activity, setActivity, refresh } = useFriends();
  const [addOpen, setAddOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  const accepted = (friends ?? []).filter((f) => f.status === 'accepted');
  const incoming = (friends ?? []).filter((f) => f.status === 'pending' && f.incoming);

  const respond = async (friend: Friend, accept: boolean) => {
    if (!service) return;
    try {
      await service.respond(friend.friendshipId, accept);
      toast(accept ? `You and ${friend.displayName} are now friends` : 'Request declined', accept ? 'success' : 'default');
      await refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Couldn’t answer the request.', 'error');
    }
  };

  const kudos = async (item: ActivityItem) => {
    if (!service) return;
    const on = !item.kudosByMe;
    const apply = (value: boolean) => setActivity((list) => list.map((x) => (x.id === item.id ? { ...x, kudosByMe: value, kudosCount: Math.max(0, x.kudosCount + (value ? 1 : -1)) } : x)));
    apply(on);
    try {
      await service.setKudos(item.id, on);
    } catch {
      apply(!on);
      toast('Kudos didn’t send.', 'error');
    }
  };

  const latestByFriend = new Map<string, ActivityItem>();
  for (const item of activity) if (!latestByFriend.has(item.userId)) latestByFriend.set(item.userId, item);

  return (
    <>
      <Card className="p-4 sm:p-5">
        <CardHeader
          icon={UserPlus}
          iconColor="#10B981"
          eyebrow="Friends"
          title={accepted.length > 0 ? `${accepted.length} friend${accepted.length === 1 ? '' : 's'}` : 'Add your friends'}
          action={
            <div className="flex gap-1.5">
              {friends && friends.length > 0 ? (
                <Button size="sm" variant="ghost" onClick={() => setManageOpen(true)}>
                  Manage
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" icon={UserPlus} onClick={() => setAddOpen(true)}>
                Add
              </Button>
            </div>
          }
        />

        {incoming.length > 0 ? (
          <ul className="mb-3 space-y-2">
            {incoming.map((f) => (
              <li key={f.friendshipId} className="flex items-center gap-3 rounded-2xl border border-mastery/30 bg-mastery/[0.07] px-3 py-2">
                <Avatar name={f.displayName} color={f.avatarColor} size={30} />
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                  <span className="font-semibold">{f.displayName}</span> wants to be friends
                </span>
                <Button size="sm" variant="brand" icon={Check} onClick={() => void respond(f, true)} aria-label={`Accept ${f.displayName}`}>
                  Accept
                </Button>
                <Button size="sm" variant="ghost" icon={X} onClick={() => void respond(f, false)} aria-label={`Decline ${f.displayName}`} />
              </li>
            ))}
          </ul>
        ) : null}

        {friends === null ? (
          <div className="flex gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 w-24 shrink-0 animate-pulse rounded-2xl bg-fill" />
            ))}
          </div>
        ) : accepted.length === 0 ? (
          <p className="text-[14px] leading-relaxed text-muted">Share your friend link. Friends see your streak and when you’ve trained, never your marks.</p>
        ) : (
          <div className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
            {accepted.map((f) => {
              const post = latestByFriend.get(f.userId);
              return (
                <div key={f.friendshipId} className="flex w-28 shrink-0 flex-col items-center rounded-2xl border border-hairline bg-fill px-2 py-3 text-center">
                  <span className="relative">
                    <Avatar name={f.displayName} color={f.avatarColor} size={44} />
                    {f.activeToday ? <span className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-surface bg-mastery" aria-label="Trained today" /> : null}
                  </span>
                  <span className="mt-2 w-full truncate text-[13px] font-semibold text-ink">{f.displayName}</span>
                  <span className="mt-0.5 inline-flex items-center gap-1 text-[12px] tabular-nums text-muted">
                    <Flame className="size-3.5 text-brand" aria-hidden />
                    {f.streak} day{f.streak === 1 ? '' : 's'}
                  </span>
                  {post ? (
                    <button
                      type="button"
                      onClick={() => void kudos(post)}
                      title={activityMessage(post, f.displayName)}
                      aria-label={`${post.kudosByMe ? 'Remove kudos for' : 'Send kudos for'}: ${activityMessage(post, f.displayName)}`}
                      className={cn('mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold transition-colors', post.kudosByMe ? 'bg-wellness/20 text-wellness' : 'bg-ink/[0.06] text-muted hover:text-ink')}
                    >
                      <Zap className="size-3" aria-hidden />
                      {post.kudosCount > 0 ? post.kudosCount : 'Kudos'}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <AddFriendSheet open={addOpen} onClose={() => setAddOpen(false)} onAdded={() => void refresh()} />

      <Sheet open={manageOpen} onClose={() => setManageOpen(false)} title="Friends">
        <ul className="overflow-hidden rounded-[20px] border border-hairline bg-surface [&>*+*]:border-t [&>*+*]:border-hairline">
          {(friends ?? []).map((f) => (
            <li key={f.friendshipId} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={f.displayName} color={f.avatarColor} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-ink">{f.displayName}</span>
                <span className="text-[12px] text-muted">{f.status === 'accepted' ? `${f.streak}-day streak` : f.incoming ? 'Wants to be friends' : 'Request sent'}</span>
              </span>
              <ConfirmButton
                label={f.status === 'accepted' ? 'Remove' : f.incoming ? 'Decline' : 'Cancel'}
                confirmLabel="Sure?"
                onConfirm={() => {
                  service
                    ?.remove(f.friendshipId)
                    .then(() => refresh())
                    .catch((err: unknown) => toast(err instanceof Error ? err.message : 'Couldn’t remove.', 'error'));
                }}
              />
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

function AddFriendSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const toast = useToast();
  const { service } = useFriends();
  const [myCode, setMyCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !service || myCode) return;
    service
      .myCode()
      .then(setMyCode)
      .catch(() => toast('Couldn’t get your friend code.', 'error'));
  }, [open, service, myCode, toast]);

  const share = async () => {
    if (!myCode) return;
    const url = friendLink(myCode);
    const text = 'Add me on StudyFit';
    try {
      if (navigator.share) {
        await navigator.share({ title: text, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text}: ${url}`);
      toast('Friend link copied', 'success');
    } catch {
      // share sheet dismissed
    }
  };

  const send = async () => {
    if (!service) return;
    setBusy(true);
    try {
      const status = await service.sendRequest(code);
      toast(status === 'accepted' ? 'You’re now friends' : 'Request sent. They’ll see it in Squads.', 'success');
      setCode('');
      onAdded();
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'That code didn’t work.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add a friend" description="Friends see your streak and when you’ve trained. Never your marks or weak topics.">
      <div className="space-y-5">
        <div className="rounded-2xl border border-hairline bg-fill p-4 text-center">
          <p className="text-[13px] text-muted">Your friend code</p>
          <p className="type-score mt-2 text-[40px] tracking-[0.18em] text-ink">{myCode ?? '······'}</p>
          <div className="mt-3 flex justify-center gap-2">
            <Button size="sm" variant="brand" icon={Share2} disabled={!myCode} onClick={() => void share()}>
              Share link
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={Copy}
              disabled={!myCode}
              onClick={() => {
                if (!myCode) return;
                navigator.clipboard
                  .writeText(myCode)
                  .then(() => toast(`Code ${myCode} copied`, 'success'))
                  .catch(() => toast(`Your code: ${myCode}`, 'default'));
              }}
            >
              Copy code
            </Button>
          </div>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 6) void send();
          }}
        >
          <label className="sr-only" htmlFor="friend-code">
            Friend’s code
          </label>
          <input
            id="friend-code"
            value={code}
            onChange={(e) => setCode(normaliseFriendCode(e.target.value))}
            placeholder="Friend’s code"
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-xl border border-hairline bg-fill px-3 font-semibold uppercase tracking-[0.2em] text-ink placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-faint focus:border-focus/60 focus:outline-none focus:ring-4 focus:ring-focus/15"
          />
          <Button type="submit" variant="secondary" icon={UserPlus} disabled={busy || code.length !== 6}>
            Add
          </Button>
        </form>
      </div>
    </Sheet>
  );
}
