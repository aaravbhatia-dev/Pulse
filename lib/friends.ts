import type { SupabaseClient } from '@supabase/supabase-js';
import { activityFromRow } from './data/mappers';
import type { ActivityItem, DataMode } from './types';

// ─────────────────────────────────────────────────────────────────────────────
// Phase 8E: friends. Added only by personal code (link or QR), never by search.
// Friends see each other's name, colour, streak and whether they've trained today,
// plus milestone posts for kudos. Never grades, weak topics, tags or PR scores.
// ─────────────────────────────────────────────────────────────────────────────

export interface Friend {
  friendshipId: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  status: 'pending' | 'accepted';
  /** A request someone sent you (needs your answer). */
  incoming: boolean;
  streak: number;
  activeToday: boolean;
}

export interface FriendService {
  mode: DataMode;
  list(): Promise<Friend[]>;
  myCode(): Promise<string>;
  /** Returns 'accepted' when they had already asked you. */
  sendRequest(code: string): Promise<'pending' | 'accepted'>;
  respond(friendshipId: string, accept: boolean): Promise<void>;
  remove(friendshipId: string): Promise<void>;
  /** Friends' recent milestone posts (no PRs), newest first. */
  activity(friendIds: string[]): Promise<ActivityItem[]>;
  setKudos(activityId: string, on: boolean): Promise<void>;
}

type Row = Record<string, unknown>;

function cleanError(error: { message: string } | null, fallback: string): string {
  return error?.message?.replace(/^.*?:\s*/, '') || fallback;
}

export function normaliseFriendCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function createCloudFriendService(supabase: SupabaseClient, userId: string): FriendService {
  return {
    mode: 'cloud',
    async list() {
      const { data, error } = await supabase.rpc('get_friends');
      if (error) throw new Error(cleanError(error, 'Couldn’t load friends.'));
      return ((data ?? []) as Row[]).map((row) => ({
        friendshipId: String(row.friendship_id),
        userId: String(row.friend_id),
        displayName: String(row.display_name ?? 'Friend'),
        avatarColor: String(row.avatar_color ?? '#3B82F6'),
        status: row.status === 'accepted' ? 'accepted' : 'pending',
        incoming: Boolean(row.incoming),
        streak: Number(row.streak_days) || 0,
        activeToday: Boolean(row.active_today),
      }));
    },
    async myCode() {
      const { data, error } = await supabase.rpc('get_or_create_friend_code');
      if (error || !data) throw new Error(cleanError(error, 'Couldn’t get your friend code.'));
      return String(data);
    },
    async sendRequest(code) {
      const { data, error } = await supabase.rpc('send_friend_request', { p_code: normaliseFriendCode(code) });
      if (error) throw new Error(cleanError(error, 'That friend code didn’t work.'));
      return data === 'accepted' ? 'accepted' : 'pending';
    },
    async respond(friendshipId, accept) {
      const { error } = await supabase.rpc('respond_friend_request', { p_id: friendshipId, p_accept: accept });
      if (error) throw new Error(cleanError(error, 'Couldn’t answer the request.'));
    },
    async remove(friendshipId) {
      const { error } = await supabase.rpc('remove_friend', { p_id: friendshipId });
      if (error) throw new Error(cleanError(error, 'Couldn’t remove that friend.'));
    },
    async activity(friendIds) {
      if (friendIds.length === 0) return [];
      const { data, error } = await supabase
        .from('activity_feed')
        .select('id, user_id, kind, meta, created_at, activity_kudos(user_id)')
        .in('user_id', friendIds)
        .neq('kind', 'pr')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return ((data ?? []) as Row[]).map((row) => activityFromRow(row, userId));
    },
    async setKudos(activityId, on) {
      const result = on
        ? await supabase.from('activity_kudos').insert({ activity_id: activityId, user_id: userId })
        : await supabase.from('activity_kudos').delete().eq('activity_id', activityId).eq('user_id', userId);
      if (result.error && result.error.code !== '23505') throw new Error(result.error.message);
    },
  };
}

// ── Demo: friends live in localStorage, with one friend already added. ──────
const DEMO_KEY = 'studyfit_demo_friends_v1';

interface DemoState {
  code: string;
  friends: Friend[];
}

function demoLoad(meId: string): DemoState {
  try {
    const raw = window.localStorage.getItem(DEMO_KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch {
    // start fresh
  }
  const seed = (meId.replace(/[^A-Z0-9]/gi, '').toUpperCase() + 'DEMOFR').slice(0, 6).replace(/[01IO]/g, 'X');
  return {
    code: seed.padEnd(6, 'X'),
    friends: [
      { friendshipId: 'demo-f-1', userId: 'demo-friend-riya', displayName: 'Riya', avatarColor: '#10B981', status: 'accepted', incoming: false, streak: 6, activeToday: true },
      { friendshipId: 'demo-f-2', userId: 'demo-friend-kabir', displayName: 'Kabir', avatarColor: '#F59E0B', status: 'pending', incoming: true, streak: 0, activeToday: false },
    ],
  };
}

function demoSave(state: DemoState): void {
  try {
    window.localStorage.setItem(DEMO_KEY, JSON.stringify(state));
  } catch {
    // not remembered
  }
}

function createDemoFriendService(meId: string): FriendService {
  return {
    mode: 'demo',
    async list() {
      return demoLoad(meId).friends;
    },
    async myCode() {
      const state = demoLoad(meId);
      demoSave(state);
      return state.code;
    },
    async sendRequest(code) {
      const clean = normaliseFriendCode(code);
      const state = demoLoad(meId);
      if (clean.length !== 6) throw new Error('Friend codes are 6 letters or numbers.');
      if (clean === state.code) throw new Error('That’s your own friend code');
      const id = `demo-f-${clean}`;
      if (!state.friends.some((f) => f.friendshipId === id)) {
        state.friends.push({ friendshipId: id, userId: `demo-friend-${clean}`, displayName: `Friend ${clean.slice(0, 3)}`, avatarColor: '#8B5CF6', status: 'pending', incoming: false, streak: 0, activeToday: false });
        demoSave(state);
      }
      return 'pending';
    },
    async respond(friendshipId, accept) {
      const state = demoLoad(meId);
      state.friends = accept
        ? state.friends.map((f) => (f.friendshipId === friendshipId ? { ...f, status: 'accepted', incoming: false, streak: 3, activeToday: false } : f))
        : state.friends.filter((f) => f.friendshipId !== friendshipId);
      demoSave(state);
    },
    async remove(friendshipId) {
      const state = demoLoad(meId);
      state.friends = state.friends.filter((f) => f.friendshipId !== friendshipId);
      demoSave(state);
    },
    async activity() {
      return [];
    },
    async setKudos() {
      // Demo friends don't post.
    },
  };
}

export function getFriendService(options: { mode: DataMode; userId: string; supabase: SupabaseClient | null }): FriendService {
  return options.mode === 'cloud' && options.supabase ? createCloudFriendService(options.supabase, options.userId) : createDemoFriendService(options.userId);
}
