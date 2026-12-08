import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { activityFromRow } from '../data/mappers';
import { PRIVATE_REALTIME } from '../supabase/config';
import type { ActivityItem, LeaderboardRow, PresenceInfo, Squad } from '../types';
import type { SquadRealtimeHandlers, SquadService } from './service';

type Row = Record<string, unknown>;

function squadFromRow(row: Row): Squad {
  return {
    id: String(row.id),
    name: String(row.name),
    inviteCode: String(row.invite_code),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
  };
}

function errorMessage(error: { message: string } | null, fallback: string): string {
  return error?.message?.replace(/^.*?:\s*/, '') || fallback;
}

/** Supabase-backed squads: RPCs for membership, RLS-guarded feed, Realtime Presence + Postgres Changes. */
export function createCloudSquadService(supabase: SupabaseClient, userId: string): SquadService {
  const presenceChannels = new Map<string, RealtimeChannel>();
  let currentPresence: PresenceInfo | null = null;

  return {
    mode: 'cloud',

    async listSquads() {
      const { data, error } = await supabase
        .from('squad_members')
        .select('role, status, squads(id, name, invite_code, created_by, created_at)')
        .eq('user_id', userId)
        .eq('status', 'accepted');
      if (error) throw new Error(error.message);
      return ((data ?? []) as Row[])
        .map((row) => row.squads as Row | null)
        .filter((row): row is Row => Boolean(row))
        .map(squadFromRow)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },

    async createSquad(name) {
      const { data, error } = await supabase.rpc('create_squad', { p_name: name });
      if (error || !data) throw new Error(errorMessage(error, 'Could not create the squad.'));
      return squadFromRow(data as Row);
    },

    async joinSquad(code) {
      const { data, error } = await supabase.rpc('join_squad', { p_code: code.trim().toUpperCase() });
      if (error || !data) throw new Error(errorMessage(error, 'No squad found for that invite code.'));
      return squadFromRow(data as Row);
    },

    async leaveSquad(squadId) {
      const { error } = await supabase.rpc('leave_squad', { p_squad_id: squadId });
      if (error) throw new Error(error.message);
      const channel = presenceChannels.get(squadId);
      if (channel) {
        await supabase.removeChannel(channel);
        presenceChannels.delete(squadId);
      }
    },

    async getPrimarySquad() {
      const { data, error } = await supabase.from('profiles').select('primary_squad_id').eq('id', userId).maybeSingle();
      if (error) return null;
      const id = (data as Row | null)?.primary_squad_id;
      return id ? String(id) : null;
    },

    async setPrimarySquad(squadId) {
      const { error } = await supabase.rpc('set_primary_squad', { p_squad_id: squadId });
      if (error) throw new Error(errorMessage(error, 'Could not change your main squad.'));
    },

    async leaderboard(squadId, me, weekStart, today) {
      const { data, error } = await supabase.rpc('get_squad_leaderboard', {
        p_squad_id: squadId,
        p_week_start: weekStart,
        p_today: today,
      });
      if (error) throw new Error(error.message);
      const rows: LeaderboardRow[] = ((data ?? []) as Row[]).map((row) => ({
        userId: String(row.member_id),
        displayName: String(row.display_name),
        avatarColor: String(row.avatar_color),
        weeklyXp: Number(row.weekly_xp) || 0,
        ringClosurePct: Number(row.ring_closure_pct) || 0,
        streak: Number(row.streak_days) || 0,
        ringsClosedToday: Number(row.rings_closed_today) || 0,
        isMe: Boolean(row.is_me),
      }));
      // Overlay this device's freshest numbers so your row updates instantly after a session.
      return rows
        .map((row) =>
          row.isMe
            ? {
                ...row,
                displayName: me.displayName,
                avatarColor: me.avatarColor,
                weeklyXp: me.weeklyXp,
                ringClosurePct: me.ringClosurePct,
                streak: me.streak,
                ringsClosedToday: me.ringsClosedToday,
              }
            : row,
        )
        .sort((a, b) => b.weeklyXp - a.weeklyXp || a.displayName.localeCompare(b.displayName));
    },

    async feed(_squadId, memberIds) {
      if (memberIds.length === 0) return [];
      const { data, error } = await supabase
        .from('activity_feed')
        .select('id, user_id, kind, meta, created_at, activity_kudos(user_id)')
        .in('user_id', memberIds)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw new Error(error.message);
      return ((data ?? []) as Row[]).map((row) => activityFromRow(row, userId));
    },

    async setKudos(activityId, on) {
      const result = on
        ? await supabase.from('activity_kudos').insert({ activity_id: activityId, user_id: userId })
        : await supabase.from('activity_kudos').delete().eq('activity_id', activityId).eq('user_id', userId);
      // A duplicate insert (double tap across devices) is harmless.
      if (result.error && result.error.code !== '23505') throw new Error(result.error.message);
    },

    async postActivity(kind, _meta, ref) {
      // The server builds the post from saved data, so nothing here can be inflated.
      const { error } = await supabase.rpc('post_activity', {
        p_kind: kind,
        p_ref: ref?.id ?? null,
        p_date: ref?.date ?? null,
      });
      if (error) throw new Error(error.message);
    },

    connect(squadIds, handlers: SquadRealtimeHandlers) {
      const feedChannel = supabase
        .channel(`studyfit-feed:${userId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_feed' }, (payload) => {
          const row = payload.new as Row;
          const item: ActivityItem = activityFromRow({ ...row, activity_kudos: [] }, userId);
          handlers.onFeedInsert(item);
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_kudos' }, (payload) => {
          const row = payload.new as Row;
          handlers.onKudos(String(row.activity_id), String(row.user_id), 1);
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'activity_kudos' }, (payload) => {
          const row = payload.old as Row;
          if (row.activity_id) handlers.onKudos(String(row.activity_id), String(row.user_id), -1);
        })
        .subscribe();

      for (const squadId of squadIds) {
        if (presenceChannels.has(squadId)) continue;
        const channel = supabase.channel(`squad:${squadId}`, {
          config: { presence: { key: userId }, private: PRIVATE_REALTIME },
        });
        channel
          .on('presence', { event: 'sync' }, () => {
            const state = channel.presenceState<PresenceInfo>();
            const seen = new Map<string, PresenceInfo>();
            for (const entries of Object.values(state)) {
              for (const entry of entries) {
                if (entry && typeof entry.userId === 'string' && new Date(entry.endsAt).getTime() > Date.now()) {
                  seen.set(entry.userId, {
                    userId: entry.userId,
                    displayName: entry.displayName,
                    avatarColor: entry.avatarColor,
                    subject: entry.subject,
                    intensity: entry.intensity,
                    title: entry.title,
                    startedAt: entry.startedAt,
                    endsAt: entry.endsAt,
                  });
                }
              }
            }
            handlers.onPresence(squadId, [...seen.values()]);
          })
          .subscribe(async (status) => {
            if (status === 'SUBSCRIBED' && currentPresence) await channel.track(currentPresence);
          });
        presenceChannels.set(squadId, channel);
      }

      return () => {
        supabase.removeChannel(feedChannel);
        for (const [squadId, channel] of presenceChannels) {
          supabase.removeChannel(channel);
          presenceChannels.delete(squadId);
        }
      };
    },

    trackPresence(info) {
      currentPresence = info;
      for (const channel of presenceChannels.values()) {
        if (info) channel.track(info);
        else channel.untrack();
      }
    },
  };
}
