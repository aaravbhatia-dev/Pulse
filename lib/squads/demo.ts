import { MAX_SQUADS, MODES, STORAGE_KEYS } from '../constants';
import { readJSON, writeJSON } from '../data/repository';
import { diffDays, startOfWeek, toISODate } from '../dates';
import { createRng, hashString, inviteCode, uuid } from '../id';
import { SUBJECTS, subjectTopics } from '../syllabus';
import type {
  ActivityItem,
  ActivityKind,
  ActivityMeta,
  Intensity,
  ISODate,
  LeaderboardRow,
  PresenceInfo,
  Squad,
  SubjectCode,
} from '../types';
import type { SquadRealtimeHandlers, SquadService } from './service';

// ─────────────────────────────────────────────────────────────────────────────
// Demo squads: a believable, self-running squad that lives in localStorage.
// Squadmates "study" on a schedule (live presence), finish sessions, post
// milestones and give your milestones kudos — no backend required.
// ─────────────────────────────────────────────────────────────────────────────

interface DemoMember {
  userId: string;
  displayName: string;
  avatarColor: string;
  subjects: SubjectCode[];
  dailyXp: number;
  ringClosurePct: number;
  streakBase: number;
  pace: number;
  bonusXp: number;
  bonusWeek: ISODate;
}

interface DemoSquad extends Squad {
  members: DemoMember[];
}

interface DemoState {
  version: 1;
  meId: string;
  seededOn: ISODate;
  squads: DemoSquad[];
  feed: ActivityItem[];
  presence: Record<string, PresenceInfo>;
}

const FRIEND_POOL: Omit<DemoMember, 'userId' | 'bonusXp' | 'bonusWeek'>[] = [
  { displayName: 'Maya Iyer', avatarColor: '#EC4899', subjects: ['0580', '0610', '0620'], dailyXp: 168, ringClosurePct: 81, streakBase: 9, pace: 1.15 },
  { displayName: 'Liam Chen', avatarColor: '#14B8A6', subjects: ['0625', '0607', '0520'], dailyXp: 143, ringClosurePct: 72, streakBase: 4, pace: 1.0 },
  { displayName: 'Zara Ahmed', avatarColor: '#A855F7', subjects: ['0620', '0610', '0500'], dailyXp: 121, ringClosurePct: 76, streakBase: 12, pace: 0.95 },
  { displayName: 'Kabir Mehta', avatarColor: '#F59E0B', subjects: ['0580', '0625', '0620'], dailyXp: 97, ringClosurePct: 58, streakBase: 2, pace: 0.85 },
  { displayName: 'Ananya Rao', avatarColor: '#6366F1', subjects: ['0610', '0500', '0580'], dailyXp: 132, ringClosurePct: 69, streakBase: 6, pace: 1.05 },
  { displayName: 'Rohan Das', avatarColor: '#10B981', subjects: ['0450', '0417', '0625'], dailyXp: 110, ringClosurePct: 63, streakBase: 3, pace: 0.9 },
  { displayName: 'Sofia Mendes', avatarColor: '#FF5A36', subjects: ['0500', '0620', '0610'], dailyXp: 150, ringClosurePct: 79, streakBase: 15, pace: 1.1 },
];

const DEMO_SQUAD_CODE = 'OWLS27';
const TICK_MS = 20_000;

function hoursAgo(now: Date, hours: number): string {
  return new Date(now.getTime() - hours * 3_600_000).toISOString();
}

function member(index: number, week: ISODate): DemoMember {
  const base = FRIEND_POOL[index % FRIEND_POOL.length];
  return { ...base, userId: `demo-friend-${index}`, bonusXp: 0, bonusWeek: week };
}

function seedState(meId: string, now: Date): DemoState {
  const today = toISODate(now);
  const week = startOfWeek(today);
  const members = [0, 1, 2, 3].map((i) => member(i, week));
  const [maya, liam, zara, kabir] = members;
  const squad: DemoSquad = {
    id: 'demo-squad-owls',
    name: 'Study Owls',
    inviteCode: DEMO_SQUAD_CODE,
    createdBy: maya.userId,
    createdAt: hoursAgo(now, 24 * 21),
    members,
  };
  const item = (userId: string, kind: ActivityKind, meta: ActivityMeta, hours: number, kudos: number): ActivityItem => ({
    id: uuid(),
    userId,
    kind,
    meta,
    createdAt: hoursAgo(now, hours),
    kudosCount: kudos,
    kudosByMe: false,
  });
  const feed: ActivityItem[] = [
    item(maya.userId, 'rings_closed', {}, 1.6, 3),
    item(liam.userId, 'pr', { subject: '0625', score: 92 }, 4.8, 4),
    item(zara.userId, 'streak', { streak: zara.streakBase }, 19, 2),
    item(kabir.userId, 'match_sim', { subject: '0580', minutes: 90 }, 26, 1),
    item(maya.userId, 'pr', { subject: '0610', score: 88 }, 30, 3),
    item(liam.userId, 'rings_closed', {}, 44, 2),
    item(zara.userId, 'cycle_test_ready', { testName: 'Cycle Test 1' }, 70, 2),
    item(kabir.userId, 'joined_squad', { squadName: squad.name }, 24 * 5, 3),
  ];
  const presence: Record<string, PresenceInfo> = {};
  const start = (m: DemoMember, intensity: Intensity, subject: SubjectCode, minutesIn: number) => {
    const startedAt = new Date(now.getTime() - minutesIn * 60_000);
    const topic = subjectTopics(subject)[Math.floor(minutesIn) % subjectTopics(subject).length];
    presence[m.userId] = {
      userId: m.userId,
      displayName: m.displayName,
      avatarColor: m.avatarColor,
      subject,
      intensity,
      title: intensity === 'match' ? `${SUBJECTS[subject].short} timed paper` : `${topic.number} ${topic.title}`,
      startedAt: startedAt.toISOString(),
      endsAt: new Date(startedAt.getTime() + MODES[intensity].minutes * 60_000).toISOString(),
    };
  };
  start(maya, 'drill', '0610', 14);
  start(liam, 'match', '0625', 37);
  return { version: 1, meId, seededOn: today, squads: [squad], feed, presence };
}

const DEMO_PRIMARY_KEY = 'studyfit_demo_primary_squad_v1';

export function createDemoSquadService(meId: string): SquadService {
  let state: DemoState | null = null;
  let handlers: SquadRealtimeHandlers | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const timeouts = new Set<ReturnType<typeof setTimeout>>();
  let myPresence: PresenceInfo | null = null;

  const load = (): DemoState => {
    if (state) return state;
    const stored = readJSON<DemoState>(STORAGE_KEYS.demoSquads);
    state = stored && stored.version === 1 && stored.meId === meId ? stored : seedState(meId, new Date());
    save();
    return state;
  };
  const save = () => {
    if (state) writeJSON(STORAGE_KEYS.demoSquads, state);
  };

  const membersOf = (squad: DemoSquad) => squad.members.map((m) => m.userId).concat(meId);

  const presenceFor = (squad: DemoSquad): PresenceInfo[] => {
    const s = load();
    const now = Date.now();
    const list = squad.members
      .map((m) => s.presence[m.userId])
      .filter((p): p is PresenceInfo => Boolean(p) && new Date(p.endsAt).getTime() > now);
    if (myPresence) list.unshift(myPresence);
    return list;
  };

  const emitPresence = () => {
    if (!handlers) return;
    for (const squad of load().squads) handlers.onPresence(squad.id, presenceFor(squad));
  };

  const emitFeed = (item: ActivityItem) => handlers?.onFeedInsert(item);

  const later = (ms: number, fn: () => void) => {
    const id = setTimeout(() => {
      timeouts.delete(id);
      fn();
    }, ms);
    timeouts.add(id);
  };

  /** One simulation step: finish sessions, maybe start new ones, maybe post milestones. */
  const tick = () => {
    const s = load();
    const now = new Date();
    const nowMs = now.getTime();
    const hour = now.getHours();
    const week = startOfWeek(toISODate(now));
    const rng = createRng(hashString(`${nowMs}`));
    const activeHours = hour >= 6 && hour < 23;
    let changed = false;

    for (const squad of s.squads) {
      for (const m of squad.members) {
        if (m.bonusWeek !== week) {
          m.bonusWeek = week;
          m.bonusXp = 0;
        }
        const current = s.presence[m.userId];
        if (current) {
          // Live XP while studying: 1 XP per minute.
          m.bonusXp += TICK_MS / 60_000;
          if (new Date(current.endsAt).getTime() <= nowMs) {
            delete s.presence[m.userId];
            changed = true;
            if (rng() < 0.4) {
              const kind: ActivityKind =
                current.intensity === 'match' ? 'match_sim' : hour >= 18 && rng() < 0.5 ? 'rings_closed' : 'pr';
              const meta: ActivityMeta =
                kind === 'match_sim'
                  ? { subject: current.subject, minutes: 90 }
                  : kind === 'pr'
                    ? { subject: current.subject, score: 72 + Math.floor(rng() * 25) }
                    : {};
              const item: ActivityItem = {
                id: uuid(),
                userId: m.userId,
                kind,
                meta,
                createdAt: now.toISOString(),
                kudosCount: 0,
                kudosByMe: false,
              };
              s.feed.unshift(item);
              emitFeed(item);
            }
          }
          continue;
        }
        const studying = squad.members.filter((x) => s.presence[x.userId]).length;
        const chance = activeHours ? 0.1 * m.pace : 0.015;
        if (studying < 3 && rng() < chance) {
          const intensity: Intensity = rng() < 0.45 ? 'warmup' : rng() < 0.8 ? 'drill' : 'match';
          const subject = m.subjects[Math.floor(rng() * m.subjects.length)];
          const topics = subjectTopics(subject);
          const topic = topics[Math.floor(rng() * topics.length)];
          const startedAt = new Date(nowMs - Math.floor(rng() * 3) * 60_000);
          s.presence[m.userId] = {
            userId: m.userId,
            displayName: m.displayName,
            avatarColor: m.avatarColor,
            subject,
            intensity,
            title: intensity === 'match' ? `${SUBJECTS[subject].short} timed paper` : `${topic.number} ${topic.title}`,
            startedAt: startedAt.toISOString(),
            endsAt: new Date(startedAt.getTime() + MODES[intensity].minutes * 60_000).toISOString(),
          };
          changed = true;
        }
      }
    }
    s.feed = s.feed.slice(0, 60);
    save();
    if (changed) emitPresence();
  };

  return {
    mode: 'demo',

    async listSquads() {
      return load().squads.map(({ members: _members, ...squad }) => squad);
    },

    async createSquad(name) {
      const s = load();
      const trimmed = name.trim();
      if (trimmed.length < 2) throw new Error('Squad name must be at least 2 characters.');
      if (s.squads.length >= MAX_SQUADS) throw new Error(`You're already in ${MAX_SQUADS} squads. Leave one to start another.`);
      const squad: DemoSquad = {
        id: `demo-squad-${uuid()}`,
        name: trimmed.slice(0, 40),
        inviteCode: inviteCode(),
        createdBy: meId,
        createdAt: new Date().toISOString(),
        members: [],
      };
      s.squads.push(squad);
      save();
      handlers?.onSquadsChanged?.();
      const { members: _members, ...plain } = squad;
      return plain;
    },

    async joinSquad(code) {
      const s = load();
      const clean = code.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(clean)) throw new Error('Invite codes are 6 letters or numbers.');
      if (s.squads.some((squad) => squad.inviteCode === clean)) throw new Error('You are already in this squad.');
      if (s.squads.length >= MAX_SQUADS) throw new Error(`You're already in ${MAX_SQUADS} squads. Leave one to join another.`);
      const rng = createRng(hashString(clean));
      const week = startOfWeek(toISODate(new Date()));
      const offset = 4 + Math.floor(rng() * 3);
      const members = [0, 1, 2].map((i) => ({ ...member(offset + i, week), userId: `demo-friend-${clean}-${i}` }));
      const now = new Date();
      const squad: DemoSquad = {
        id: `demo-squad-${clean}`,
        name: `Squad ${clean}`,
        inviteCode: clean,
        createdBy: members[0].userId,
        createdAt: hoursAgo(now, 24 * 9),
        members,
      };
      s.squads.push(squad);
      const joined: ActivityItem = {
        id: uuid(),
        userId: meId,
        kind: 'joined_squad',
        meta: { squadName: squad.name },
        createdAt: now.toISOString(),
        kudosCount: 0,
        kudosByMe: false,
      };
      s.feed.unshift(
        joined,
        {
          id: uuid(),
          userId: members[0].userId,
          kind: 'pr',
          meta: { subject: members[0].subjects[0], score: 84 },
          createdAt: hoursAgo(now, 3),
          kudosCount: 2,
          kudosByMe: false,
        },
        {
          id: uuid(),
          userId: members[1].userId,
          kind: 'rings_closed',
          meta: {},
          createdAt: hoursAgo(now, 20),
          kudosCount: 1,
          kudosByMe: false,
        },
      );
      save();
      handlers?.onSquadsChanged?.();
      const { members: _members, ...plain } = squad;
      return plain;
    },

    async leaveSquad(squadId) {
      const s = load();
      s.squads = s.squads.filter((squad) => squad.id !== squadId);
      save();
      handlers?.onSquadsChanged?.();
    },

    async getPrimarySquad() {
      try {
        return window.localStorage.getItem(DEMO_PRIMARY_KEY);
      } catch {
        return null;
      }
    },

    async setPrimarySquad(squadId) {
      try {
        if (squadId) window.localStorage.setItem(DEMO_PRIMARY_KEY, squadId);
        else window.localStorage.removeItem(DEMO_PRIMARY_KEY);
      } catch {
        // not remembered
      }
    },

    async leaderboard(squadId, me, weekStart, today) {
      const s = load();
      const squad = s.squads.find((x) => x.id === squadId);
      if (!squad) return [];
      const now = new Date();
      const dayFraction = Math.min(1, Math.max(0, (now.getHours() + now.getMinutes() / 60 - 7) / 15));
      const daysElapsed = diffDays(today, weekStart) + dayFraction;
      const sinceSeed = Math.max(0, diffDays(today, s.seededOn));
      const rows: LeaderboardRow[] = squad.members.map((m) => {
        const jitter = 0.9 + createRng(hashString(`${m.userId}:${weekStart}`))() * 0.2;
        const bonus = m.bonusWeek === weekStart ? m.bonusXp : 0;
        return {
          userId: m.userId,
          displayName: m.displayName,
          avatarColor: m.avatarColor,
          weeklyXp: Math.round(m.dailyXp * daysElapsed * jitter + bonus),
          ringClosurePct: m.ringClosurePct,
          streak: m.streakBase + sinceSeed,
          ringsClosedToday: Math.min(3, Math.floor(dayFraction * 3 * m.pace + (s.presence[m.userId] ? 0.4 : 0))),
          isMe: false,
        };
      });
      rows.push({ ...me, isMe: true });
      return rows.sort((a, b) => b.weeklyXp - a.weeklyXp || a.displayName.localeCompare(b.displayName));
    },

    async feed(squadId) {
      const s = load();
      const squad = s.squads.find((x) => x.id === squadId);
      if (!squad) return [];
      const ids = new Set(membersOf(squad));
      return s.feed.filter((item) => ids.has(item.userId)).slice(0, 40);
    },

    async setKudos(activityId, on) {
      const s = load();
      const item = s.feed.find((x) => x.id === activityId);
      if (!item || item.kudosByMe === on) return;
      item.kudosByMe = on;
      item.kudosCount = Math.max(0, item.kudosCount + (on ? 1 : -1));
      save();
    },

    async postActivity(kind, meta) {
      const s = load();
      const item: ActivityItem = {
        id: uuid(),
        userId: meId,
        kind,
        meta,
        createdAt: new Date().toISOString(),
        kudosCount: 0,
        kudosByMe: false,
      };
      s.feed.unshift(item);
      save();
      emitFeed(item);
      // Squadmates notice: a few kudos roll in over the next ~20 seconds.
      const friends = s.squads.flatMap((squad) => squad.members);
      const count = Math.min(friends.length, 1 + Math.floor(Math.random() * 3));
      for (let i = 0; i < count; i += 1) {
        const friend = friends[(i * 7 + Math.floor(Math.random() * friends.length)) % friends.length];
        later(4000 + Math.random() * 16000, () => {
          const current = load().feed.find((x) => x.id === item.id);
          if (!current) return;
          current.kudosCount += 1;
          save();
          handlers?.onKudos(item.id, friend.userId, 1);
        });
      }
    },

    connect(_squadIds, nextHandlers) {
      handlers = nextHandlers;
      load();
      emitPresence();
      if (timer) clearInterval(timer);
      timer = setInterval(tick, TICK_MS);
      return () => {
        if (timer) clearInterval(timer);
        timer = null;
        for (const id of timeouts) clearTimeout(id);
        timeouts.clear();
        handlers = null;
      };
    },

    trackPresence(info) {
      myPresence = info;
      emitPresence();
    },
  };
}

/** Clears demo squads (used by "Reset demo data"). */
export function resetDemoSquads(): void {
  writeJSON(STORAGE_KEYS.demoSquads, null);
}

export const DEMO_INVITE_CODE = DEMO_SQUAD_CODE;
