import type { SupabaseClient } from '@supabase/supabase-js';
import { SUBJECTS } from '../syllabus';
import type {
  ActivityItem,
  ActivityKind,
  ActivityMeta,
  DataMode,
  ISODate,
  LeaderboardRow,
  MyStanding,
  PresenceInfo,
  Squad,
} from '../types';
import { createCloudSquadService } from './cloud';
import { createDemoSquadService } from './demo';

export interface SquadRealtimeHandlers {
  onFeedInsert(item: ActivityItem): void;
  onKudos(activityId: string, userId: string, delta: 1 | -1): void;
  onPresence(squadId: string, presence: PresenceInfo[]): void;
  onSquadsChanged?(): void;
}

/** What a feed post refers to, so the server can verify it: a session or cycle test id, or a day. */
export interface ActivityRef {
  id?: string | null;
  date?: ISODate | null;
}

export interface SquadService {
  mode: DataMode;
  listSquads(): Promise<Squad[]>;
  createSquad(name: string): Promise<Squad>;
  joinSquad(code: string): Promise<Squad>;
  leaveSquad(squadId: string): Promise<void>;
  /** The squad shown first (Today's studying-now bar, notifications). */
  getPrimarySquad(): Promise<string | null>;
  setPrimarySquad(squadId: string | null): Promise<void>;
  leaderboard(squadId: string, me: MyStanding, weekStart: ISODate, today: ISODate): Promise<LeaderboardRow[]>;
  feed(squadId: string, memberIds: string[]): Promise<ActivityItem[]>;
  setKudos(activityId: string, on: boolean): Promise<void>;
  /**
   * Shares a milestone with the squad. In cloud mode the server re-derives the post from
   * saved data (`ref`) and rejects claims it can't verify; `meta` is used by demo mode.
   */
  postActivity(kind: ActivityKind, meta: ActivityMeta, ref?: ActivityRef): Promise<void>;
  /** Opens realtime feed/kudos + presence subscriptions. Returns a cleanup function. */
  connect(squadIds: string[], handlers: SquadRealtimeHandlers): () => void;
  /** Broadcasts (or clears) "studying now" to every connected squad. */
  trackPresence(info: PresenceInfo | null): void;
}

let cached: { key: string; service: SquadService } | null = null;

export function getSquadService(options: {
  mode: DataMode;
  userId: string;
  supabase: SupabaseClient | null;
}): SquadService {
  const key = `${options.mode}:${options.userId}`;
  if (cached?.key === key) return cached.service;
  const service =
    options.mode === 'cloud' && options.supabase
      ? createCloudSquadService(options.supabase, options.userId)
      : createDemoSquadService(options.userId);
  cached = { key, service };
  return service;
}

/** Drops the cached service (after sign-out or a demo reset). */
export function resetSquadService(): void {
  cached = null;
}

export function activityMessage(item: ActivityItem, name: string): string {
  const subject = item.meta.subject ? SUBJECTS[item.meta.subject] : null;
  const subjectText = subject ? `${subject.short} ${subject.code}` : 'a paper';
  switch (item.kind) {
    case 'rings_closed':
      return `${name} closed all 3 rings`;
    case 'pr':
      return `${name} hit a ${item.meta.score ?? 0}% Past Paper PR in ${subjectText}`;
    case 'streak':
      return `${name} ${name === 'You' ? 'are' : 'is'} on a ${item.meta.streak ?? 0}-day streak`;
    case 'match_sim':
      return `${name} finished a ${item.meta.minutes ?? 90}-min Match Sim · ${subjectText}`;
    case 'cycle_test_ready':
      return `${name} completed every task in the ${item.meta.testName ?? 'Cycle Test'} plan`;
    case 'joined_squad':
      return `${name} joined ${item.meta.squadName ?? 'the squad'}`;
    default:
      return `${name} trained`;
  }
}
