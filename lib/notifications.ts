'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { playUiSound } from '@/lib/sound';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import type { DataMode } from '@/lib/types';

/**
 * In-app notifications. The server writes them (scheduler: streak rescue, review nudges,
 * countdowns; triggers: squad milestones and kudos); the app lists them, marks them read and
 * streams new ones over Realtime. Demo mode shows a few seeded examples.
 */

export type NotificationType = 'streak' | 'review' | 'countdown' | 'social' | 'kudos' | 'system';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPrefs {
  streak: boolean;
  review: boolean;
  countdown: boolean;
  social: boolean;
  push: boolean;
  email: boolean;
  quietStart: string;
  quietEnd: string;
}

export const DEFAULT_PREFS: NotificationPrefs = { streak: true, review: true, countdown: true, social: true, push: false, email: false, quietStart: '22:30', quietEnd: '07:00' };

const DEMO_KEY = 'studyfit_demo_notifications_v1';
const DEMO_PREFS_KEY = 'studyfit_demo_notification_prefs_v1';

function demoSeed(): AppNotification[] {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  return [
    { id: 'demo-1', type: 'kudos', title: 'Riya sent you kudos', body: '', link: '/squads', readAt: null, createdAt: ago(25) },
    { id: 'demo-2', type: 'review', title: 'Reviews are due', body: '4 items are ready for a quick Warm-Up.', link: '/training?mode=warmup', readAt: null, createdAt: ago(140) },
    { id: 'demo-3', type: 'countdown', title: 'Physics Paper 4 is in 7 days', body: 'Check your plan is on track.', link: '/plan', readAt: ago(60), createdAt: ago(60 * 26) },
  ];
}

// ── A tiny shared store, so the bell badge and the sheet agree ───────────────

interface State {
  items: AppNotification[];
  loaded: boolean;
}

let state: State = { items: [], loaded: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const setState = (next: Partial<State>) => {
  state = { ...state, ...next };
  emit();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => state;
const SERVER: State = { items: [], loaded: false };

function fromRow(row: Record<string, unknown>): AppNotification {
  return {
    id: String(row.id),
    type: row.type as NotificationType,
    title: String(row.title),
    body: String(row.body ?? ''),
    link: (row.link as string | null) ?? null,
    readAt: (row.read_at as string | null) ?? null,
    createdAt: String(row.created_at),
  };
}

async function fetchAll(mode: DataMode): Promise<AppNotification[]> {
  if (mode === 'demo') {
    try {
      const raw = window.localStorage.getItem(DEMO_KEY);
      return raw ? (JSON.parse(raw) as AppNotification[]) : demoSeed();
    } catch {
      return demoSeed();
    }
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from('notifications').select('id, type, title, body, link, read_at, created_at').order('created_at', { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => fromRow(r as Record<string, unknown>));
}

function saveDemo(items: AppNotification[]) {
  try {
    window.localStorage.setItem(DEMO_KEY, JSON.stringify(items));
  } catch {
    // not remembered
  }
}

/** Loads notifications and keeps them live. Mount once (AppShell). */
export function useNotificationFeed(mode: DataMode, userId: string | null): void {
  useEffect(() => {
    let cancelled = false;
    fetchAll(mode)
      .then((items) => !cancelled && setState({ items, loaded: true }))
      .catch(() => !cancelled && setState({ loaded: true }));
    if (mode !== 'cloud' || !userId) return () => void (cancelled = true);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return () => void (cancelled = true);
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, (payload) => {
        const item = fromRow(payload.new as Record<string, unknown>);
        setState({ items: [item, ...state.items.filter((n) => n.id !== item.id)].slice(0, 50) });
        playUiSound('notify');
      })
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [mode, userId]);
}

export function useNotifications() {
  const snap = useSyncExternalStore(subscribe, getSnapshot, () => SERVER);
  return { ...snap, unread: snap.items.filter((n) => !n.readAt).length };
}

export async function markRead(mode: DataMode, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const now = new Date().toISOString();
  const items = state.items.map((n) => (ids.includes(n.id) && !n.readAt ? { ...n, readAt: now } : n));
  setState({ items });
  if (mode === 'demo') return saveDemo(items);
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  await supabase.from('notifications').update({ read_at: now }).in('id', ids).is('read_at', null);
}

// ── Preferences ──────────────────────────────────────────────────────────────

export async function loadPrefs(mode: DataMode, userId: string | null): Promise<NotificationPrefs> {
  if (mode === 'demo' || !userId) {
    try {
      return { ...DEFAULT_PREFS, ...(JSON.parse(window.localStorage.getItem(DEMO_PREFS_KEY) ?? '{}') as Partial<NotificationPrefs>) };
    } catch {
      return DEFAULT_PREFS;
    }
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return DEFAULT_PREFS;
  const { data } = await supabase.from('profiles').select('notification_prefs').eq('id', userId).maybeSingle();
  return { ...DEFAULT_PREFS, ...((data as { notification_prefs?: Partial<NotificationPrefs> } | null)?.notification_prefs ?? {}) };
}

export async function savePrefs(mode: DataMode, userId: string | null, prefs: NotificationPrefs): Promise<void> {
  if (mode === 'demo' || !userId) {
    try {
      window.localStorage.setItem(DEMO_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // not remembered
    }
    return;
  }
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  const { error } = await supabase.from('profiles').update({ notification_prefs: prefs }).eq('id', userId);
  if (error) throw new Error(error.message);
}

// ── Web Push (phone notifications) ───────────────────────────────────────────

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export const pushConfigured = VAPID_PUBLIC_KEY.length > 0;

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Asks for permission (from a tap) and stores the subscription. */
export async function enablePush(): Promise<'on' | 'denied' | 'unavailable'> {
  if (!pushSupported() || !pushConfigured) return 'unavailable';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';
  const registration = await navigator.serviceWorker.ready;
  const subscription = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(VAPID_PUBLIC_KEY) }));
  const json = subscription.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  const supabase = getSupabaseBrowserClient();
  if (supabase && json.endpoint && json.keys?.p256dh && json.keys.auth) {
    await supabase.from('push_subscriptions').upsert({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth }, { onConflict: 'endpoint' });
  }
  return 'on';
}

export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  const supabase = getSupabaseBrowserClient();
  if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
  await subscription.unsubscribe();
}

export function timeAgo(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
