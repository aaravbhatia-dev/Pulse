'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useToast } from '@/components/ui/Toast';
import { STORAGE_KEYS } from '../constants';
import { startOfWeek, todayISO } from '../dates';
import { getSquadService, type SquadService } from '../squads/service';
import { getSupabaseBrowserClient } from '../supabase/client';
import type { ActivityItem, LeaderboardRow, PresenceInfo, Squad } from '../types';
import { remainingMs } from './session-math';
import { useMetrics, useStudyFit } from './studyfit-store';

interface SquadContextValue {
  ready: boolean;
  loading: boolean;
  squads: Squad[];
  activeSquad: Squad | null;
  selectSquad(id: string): void;
  /** The student's main squad (Today, notifications). */
  primarySquadId: string | null;
  setPrimarySquad(id: string): Promise<void>;
  leaderboard: LeaderboardRow[];
  feed: ActivityItem[];
  presence: PresenceInfo[];
  studyingCount: number;
  createSquad(name: string): Promise<Squad>;
  joinSquad(code: string): Promise<Squad>;
  leaveSquad(id: string): Promise<void>;
  toggleKudos(activityId: string): void;
  refresh(): Promise<void>;
}

const SquadContext = createContext<SquadContextValue | null>(null);

function readActiveSquadId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.activeSquad);
  } catch {
    return null;
  }
}

function writeActiveSquadId(id: string | null) {
  try {
    if (id) window.localStorage.setItem(STORAGE_KEYS.activeSquad, id);
    else window.localStorage.removeItem(STORAGE_KEYS.activeSquad);
  } catch {
    // ignore
  }
}

export function SquadProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const { status, mode, data, active } = useStudyFit();
  const metrics = useMetrics();
  const profile = data?.profile ?? null;
  const myId = profile?.id ?? null;
  const enabled = status === 'ready' && Boolean(profile?.onboarded) && Boolean(myId);

  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [squads, setSquads] = useState<Squad[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [feed, setFeed] = useState<ActivityItem[]>([]);
  const [presenceBySquad, setPresenceBySquad] = useState<Record<string, PresenceInfo[]>>({});
  const [squadsVersion, setSquadsVersion] = useState(0);

  const memberIdsRef = useRef<Set<string>>(new Set());
  const standingRef = useRef(metrics?.standing ?? null);
  useEffect(() => {
    standingRef.current = metrics?.standing ?? null;
  });

  const service: SquadService | null = useMemo(
    () => (enabled && myId ? getSquadService({ mode, userId: myId, supabase: getSupabaseBrowserClient() }) : null),
    [enabled, mode, myId],
  );

  // Load squads.
  useEffect(() => {
    if (!service) return;
    let cancelled = false;
    Promise.all([service.listSquads(), service.getPrimarySquad().catch(() => null)])
      .then(([list, primary]) => {
        if (cancelled) return;
        setSquads(list);
        const validPrimary = list.find((s) => s.id === primary)?.id ?? list[0]?.id ?? null;
        setPrimaryId(validPrimary);
        setActiveId((current) => {
          const stored = current ?? readActiveSquadId() ?? validPrimary;
          const next = list.find((s) => s.id === stored)?.id ?? validPrimary;
          writeActiveSquadId(next);
          return next;
        });
        setReady(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setReady(true);
          toast(`Couldn't load squads. ${error instanceof Error ? error.message : ''}`, 'error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [service, squadsVersion, toast]);

  // Realtime: feed inserts, kudos counters, presence for every squad.
  const squadIdsKey = squads.map((s) => s.id).join(',');
  useEffect(() => {
    if (!service || !myId) return;
    const ids = squadIdsKey ? squadIdsKey.split(',') : [];
    const disconnect = service.connect(ids, {
      onFeedInsert(item) {
        if (!memberIdsRef.current.has(item.userId)) return;
        setFeed((current) => (current.some((x) => x.id === item.id) ? current : [item, ...current].slice(0, 40)));
      },
      onKudos(activityId, userId, delta) {
        if (userId === myId) return; // already applied optimistically
        setFeed((current) =>
          current.map((x) => (x.id === activityId ? { ...x, kudosCount: Math.max(0, x.kudosCount + delta) } : x)),
        );
      },
      onPresence(squadId, list) {
        setPresenceBySquad((current) => ({ ...current, [squadId]: list }));
      },
      onSquadsChanged() {
        setSquadsVersion((v) => v + 1);
      },
    });
    return disconnect;
  }, [service, myId, squadIdsKey]);

  // Broadcast my own "studying now" while a timer is running.
  const activeKey = active ? `${active.status}:${active.lastResumedAt}:${active.accumulatedMs}:${active.subject}` : 'none';
  useEffect(() => {
    if (!service || !profile) return;
    if (active && active.status === 'running') {
      const now = Date.now();
      service.trackPresence({
        userId: profile.id,
        displayName: profile.displayName || 'You',
        avatarColor: profile.avatarColor,
        subject: active.subject,
        intensity: active.intensity,
        title: active.title,
        startedAt: active.startedAt,
        endsAt: new Date(now + remainingMs(active, now)).toISOString(),
      });
    } else {
      service.trackPresence(null);
    }
    // activeKey captures every field that changes the broadcast.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, activeKey, profile?.displayName, profile?.avatarColor]);

  const activeSquad = squads.find((s) => s.id === activeId) ?? null;

  const refresh = useCallback(async () => {
    const standing = standingRef.current;
    if (!service || !activeSquad || !standing) {
      setLeaderboard([]);
      setFeed([]);
      return;
    }
    setLoading(true);
    try {
      const today = todayISO();
      const rows = await service.leaderboard(activeSquad.id, standing, startOfWeek(today), today);
      setLeaderboard(rows);
      const ids = rows.map((r) => r.userId);
      memberIdsRef.current = new Set(ids);
      setFeed(await service.feed(activeSquad.id, ids));
    } catch (error) {
      toast(`Couldn't refresh the squad. ${error instanceof Error ? error.message : ''}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [service, activeSquad, toast]);

  // Refresh on squad change, and every minute (friends keep training).
  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  // Keep my own row fresh as soon as my numbers change.
  const standing = metrics?.standing;
  useEffect(() => {
    if (!standing) return;
    setLeaderboard((rows) =>
      rows
        .map((row) =>
          row.isMe
            ? {
                ...row,
                displayName: standing.displayName,
                avatarColor: standing.avatarColor,
                weeklyXp: standing.weeklyXp,
                ringClosurePct: standing.ringClosurePct,
                streak: standing.streak,
                ringsClosedToday: standing.ringsClosedToday,
              }
            : row,
        )
        .sort((a, b) => b.weeklyXp - a.weeklyXp || a.displayName.localeCompare(b.displayName)),
    );
  }, [standing]);

  const selectSquad = useCallback((id: string) => {
    writeActiveSquadId(id);
    setActiveId(id);
  }, []);

  const setPrimarySquad = useCallback(
    async (id: string) => {
      if (!service) return;
      const previous = primaryId;
      setPrimaryId(id);
      try {
        await service.setPrimarySquad(id);
      } catch (error) {
        setPrimaryId(previous);
        throw error;
      }
    },
    [service, primaryId],
  );

  const createSquad = useCallback(
    async (name: string) => {
      if (!service) throw new Error('Squads are not ready yet.');
      const squad = await service.createSquad(name);
      setSquads((current) => [...current.filter((s) => s.id !== squad.id), squad]);
      setPrimaryId((current) => {
        if (current) return current;
        void service.setPrimarySquad(squad.id).catch(() => undefined);
        return squad.id;
      });
      selectSquad(squad.id);
      return squad;
    },
    [service, selectSquad],
  );

  const joinSquad = useCallback(
    async (code: string) => {
      if (!service) throw new Error('Squads are not ready yet.');
      const squad = await service.joinSquad(code);
      setSquads((current) => [...current.filter((s) => s.id !== squad.id), squad]);
      setPrimaryId((current) => {
        if (current) return current;
        void service.setPrimarySquad(squad.id).catch(() => undefined);
        return squad.id;
      });
      selectSquad(squad.id);
      return squad;
    },
    [service, selectSquad],
  );

  const leaveSquad = useCallback(
    async (id: string) => {
      if (!service) return;
      await service.leaveSquad(id);
      setSquads((current) => {
        const next = current.filter((s) => s.id !== id);
        const fallback = next[0]?.id ?? null;
        writeActiveSquadId(fallback);
        setActiveId(fallback);
        setPrimaryId((p) => (p === id ? fallback : p));
        return next;
      });
    },
    [service],
  );

  const pendingKudos = useRef<Set<string>>(new Set());
  const toggleKudos = useCallback(
    (activityId: string) => {
      if (!service || pendingKudos.current.has(activityId)) return;
      const item = feed.find((x) => x.id === activityId);
      if (!item) return;
      const nextOn = !item.kudosByMe;
      const apply = (on: boolean) =>
        setFeed((current) =>
          current.map((x) =>
            x.id === activityId && x.kudosByMe !== on
              ? { ...x, kudosByMe: on, kudosCount: Math.max(0, x.kudosCount + (on ? 1 : -1)) }
              : x,
          ),
        );
      apply(nextOn);
      pendingKudos.current.add(activityId);
      service
        .setKudos(activityId, nextOn)
        .catch((error: unknown) => {
          apply(!nextOn);
          toast(`Kudos didn't send. ${error instanceof Error ? error.message : ''}`, 'error');
        })
        .finally(() => pendingKudos.current.delete(activityId));
    },
    [service, feed, toast],
  );

  const presence = useMemo(() => {
    if (!activeSquad) return [];
    const list = presenceBySquad[activeSquad.id] ?? [];
    const seen = new Set<string>();
    return list.filter((p) => (seen.has(p.userId) ? false : (seen.add(p.userId), true)));
  }, [presenceBySquad, activeSquad]);

  const studyingCount = useMemo(() => {
    const ids = new Set<string>();
    for (const list of Object.values(presenceBySquad)) for (const p of list) if (p.userId !== myId) ids.add(p.userId);
    return ids.size;
  }, [presenceBySquad, myId]);

  const value = useMemo<SquadContextValue>(
    () => ({
      ready,
      loading,
      squads,
      activeSquad,
      selectSquad,
      primarySquadId: primaryId,
      setPrimarySquad,
      leaderboard,
      feed,
      presence,
      studyingCount,
      createSquad,
      joinSquad,
      leaveSquad,
      toggleKudos,
      refresh,
    }),
    [ready, loading, squads, activeSquad, selectSquad, primaryId, setPrimarySquad, leaderboard, feed, presence, studyingCount, createSquad, joinSquad, leaveSquad, toggleKudos, refresh],
  );

  return <SquadContext.Provider value={value}>{children}</SquadContext.Provider>;
}

export function useSquads(): SquadContextValue {
  const context = useContext(SquadContext);
  if (!context) throw new Error('useSquads must be used inside <SquadProvider>');
  return context;
}
