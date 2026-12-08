'use client';

import { Bell, BookOpen, CalendarClock, Download, Flame, Layers, LayoutGrid, Mail, Moon, RotateCcw, Settings2, Share, ShieldCheck, Smartphone, Sparkles, Sun, Users, Zap, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Group, Row, SwitchRow } from '@/components/training/parts';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { DEFAULT_PREFS, disablePush, enablePush, loadPrefs, markRead, pushConfigured, pushSupported, savePrefs, timeAgo, useNotifications, type AppNotification, type NotificationPrefs, type NotificationType } from '@/lib/notifications';
import { DISCOVERY_KEYS, writeKey } from '@/lib/discovery';
import { promptInstall, useInstallPrompt } from '@/lib/pwa';
import { CURRENT_RELEASE, type ReleaseHighlight } from '@/lib/releases';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import type { DataMode } from '@/lib/types';
import { useShell } from './ShellContext';

const RELEASE_ICONS: Record<ReleaseHighlight['icon'], LucideIcon> = {
  ShieldCheck,
  Download,
  Mail,
  Sparkles,
  LayoutGrid,
  Bell,
  BookOpen,
  Layers,
  Users,
};

/** "What's new" after an update: up to three rows, shown once per version. */
export function WhatsNewSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { openTour } = useShell();
  const close = () => {
    writeKey(DISCOVERY_KEYS.releaseSeen, CURRENT_RELEASE.version);
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      title={`What’s new in StudyFit ${CURRENT_RELEASE.version}`}
      footer={
        <div className="flex gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => {
              close();
              openTour();
            }}
          >
            Take the tour
          </Button>
          <Button variant="primary" className="flex-1" onClick={close}>
            Continue
          </Button>
        </div>
      }
    >
      <ul className="space-y-6 py-2">
        {CURRENT_RELEASE.highlights.map((row) => {
          const Icon = RELEASE_ICONS[row.icon];
          return (
            <li key={row.title} className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ink/[0.07] text-ink">
                <Icon className="size-[22px]" strokeWidth={2.2} aria-hidden />
              </span>
              <div>
                <p className="text-[15px] font-semibold text-ink">{row.title}</p>
                <p className="mt-0.5 text-[14px] leading-relaxed text-muted">{row.body}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

/** The bell's sheet. Streak reminders and squad updates arrive here with notifications. */
const NOTIFICATION_ICON: Record<NotificationType, LucideIcon> = { streak: Flame, review: RotateCcw, countdown: CalendarClock, social: Users, kudos: Zap, system: Sparkles };
const NOTIFICATION_TINT: Record<NotificationType, string> = { streak: '#FF5A36', review: '#F59E0B', countdown: '#3B82F6', social: '#10B981', kudos: '#EAB308', system: '#8B5CF6' };

/** The bell: what the server has nudged you about, newest first, plus your notification settings. */
export function NotificationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { mode, userId } = useStudyFit();
  const router = useRouter();
  const { items, loaded, unread } = useNotifications();
  const [settings, setSettings] = useState(false);
  // In-app reminders are on by default: opening the bell ticks "Turn on reminders".
  useEffect(() => {
    if (open) writeKey(DISCOVERY_KEYS.remindersSeen, '1');
  }, [open]);

  const openItem = (item: AppNotification) => {
    void markRead(mode, [item.id]);
    if (item.link) {
      onClose();
      router.push(item.link);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={settings ? 'Notification settings' : 'Notifications'}
      footer={
        settings ? (
          <Button variant="secondary" className="w-full" onClick={() => setSettings(false)}>
            Back to notifications
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" icon={Settings2} onClick={() => setSettings(true)}>
              Settings
            </Button>
            <Button variant="primary" className="flex-1" disabled={unread === 0} onClick={() => void markRead(mode, items.filter((n) => !n.readAt).map((n) => n.id))}>
              Mark all read
            </Button>
          </div>
        )
      }
    >
      {settings ? (
        <NotificationSettings mode={mode} userId={userId} />
      ) : !loaded ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-surface" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Bell} title="You’re all caught up" body="Streak reminders, review nudges and squad updates will show up here." />
      ) : (
        <ul className="overflow-hidden rounded-[20px] border border-hairline bg-surface [&>*+*]:border-t [&>*+*]:border-hairline">
          {items.map((item) => {
            const Icon = NOTIFICATION_ICON[item.type] ?? Bell;
            const tint = NOTIFICATION_TINT[item.type] ?? '#8E8E93';
            return (
              <li key={item.id}>
                <button type="button" onClick={() => openItem(item)} className="flex w-full items-start gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05]">
                  <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: `${tint}22`, color: tint }}>
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={item.readAt ? 'block text-[15px] text-muted' : 'block text-[15px] font-semibold text-ink'}>{item.title}</span>
                    {item.body ? <span className="mt-0.5 block text-[13px] text-muted">{item.body}</span> : null}
                    <span className="mt-0.5 block text-[12px] text-faint">{timeAgo(item.createdAt)}</span>
                  </span>
                  {!item.readAt ? <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-label="Unread" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}

function NotificationSettings({ mode, userId }: { mode: DataMode; userId: string | null }) {
  const toast = useToast();
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  useEffect(() => {
    loadPrefs(mode, userId).then(setPrefs).catch(() => setPrefs(DEFAULT_PREFS));
    writeKey(DISCOVERY_KEYS.remindersSeen, '1');
  }, [mode, userId]);
  if (!prefs) return <div className="h-40 animate-pulse rounded-2xl bg-surface" />;

  const update = (patch: Partial<NotificationPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(mode, userId, next).catch(() => toast('Couldn’t save your settings.', 'error'));
  };
  const togglePush = async (on: boolean) => {
    if (!on) {
      await disablePush().catch(() => undefined);
      update({ push: false });
      return;
    }
    const result = await enablePush().catch(() => 'unavailable' as const);
    if (result === 'on') update({ push: true });
    else toast(result === 'denied' ? 'Notifications are blocked in your browser settings.' : 'Phone alerts aren’t set up on this device yet.', 'default');
  };
  const rows: { key: keyof NotificationPrefs; label: string; detail: string }[] = [
    { key: 'streak', label: 'Streak rescue', detail: 'At 8:30 pm if your streak is at risk' },
    { key: 'review', label: 'Review nudges', detail: 'When topics or flashcards are due' },
    { key: 'countdown', label: 'Countdowns', detail: '14 days, 7 days and 48 hours before a paper or cycle test' },
    { key: 'social', label: 'Squad updates', detail: 'Kudos, rings closed and personal bests' },
  ];
  return (
    <div className="space-y-5">
      <Group>
        {rows.map((row) => (
          <SwitchRow key={row.key} icon={Bell} tint="#64748B" label={row.label} detail={row.detail} checked={Boolean(prefs[row.key])} onChange={(on) => update({ [row.key]: on })} />
        ))}
      </Group>
      <Group footer={pushSupported() ? (pushConfigured ? 'Up to 3 a day, never in quiet hours. On iPhone, add StudyFit to your Home Screen first.' : 'Phone alerts switch on once StudyFit’s push keys are added. In-app notifications already work.') : 'This browser can’t show phone alerts. In-app notifications still work.'}>
        <SwitchRow icon={Smartphone} tint="#3B82F6" label="Phone alerts" detail="Push notifications on this device" checked={prefs.push} disabled={mode === 'demo' || !pushSupported() || !pushConfigured} onChange={(on) => void togglePush(on)} />
      </Group>
      <Group label="Quiet hours" footer="No notifications between these times.">
        <Row icon={Moon} tint="#8B5CF6" label="From">
          <input type="time" value={prefs.quietStart} onChange={(e) => update({ quietStart: e.target.value || '22:30' })} className="rounded-lg border border-hairline bg-fill px-2 py-1 text-[15px] text-ink" aria-label="Quiet hours start" />
        </Row>
        <Row icon={Sun} tint="#F59E0B" label="Until">
          <input type="time" value={prefs.quietEnd} onChange={(e) => update({ quietEnd: e.target.value || '07:00' })} className="rounded-lg border border-hairline bg-fill px-2 py-1 text-[15px] text-ink" aria-label="Quiet hours end" />
        </Row>
      </Group>
    </div>
  );
}

/**
 * Install primer, offered at a moment of value (after the second session), never on
 * first launch. Uses the native prompt where available, a short guide on iPhone.
 */
export function InstallPrimer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { canInstall, installed, ios } = useInstallPrompt();
  const dismiss = () => {
    writeKey(DISCOVERY_KEYS.installPrimerDismissed, '1');
    onClose();
  };
  const install = async () => {
    const accepted = await promptInstall();
    if (accepted) dismiss();
  };
  return (
    <Sheet
      open={open}
      onClose={dismiss}
      title="Keep StudyFit one tap away"
      description="Open it like an app, full screen, and get reminders before your streak breaks."
      footer={
        installed ? (
          <Button variant="primary" className="w-full" onClick={dismiss}>
            Done
          </Button>
        ) : canInstall ? (
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={dismiss}>
              Not now
            </Button>
            <Button variant="primary" className="flex-1" icon={Download} onClick={() => void install()}>
              Add to Home Screen
            </Button>
          </div>
        ) : (
          <Button variant="primary" className="w-full" onClick={dismiss}>
            Got it
          </Button>
        )
      }
    >
      {installed ? (
        <p className="text-[14px] text-muted">StudyFit is already on your Home Screen.</p>
      ) : ios ? (
        <ol className="space-y-4 text-[15px] text-ink">
          <li className="flex items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-fill text-[13px] font-semibold">1</span>
            <span>
              Tap <Share className="inline size-4 align-[-3px]" aria-label="Share" /> Share in Safari’s toolbar.
            </span>
          </li>
          <li className="flex items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-fill text-[13px] font-semibold">2</span>
            <span>
              Choose <span className="font-semibold">Add to Home Screen</span>.
            </span>
          </li>
          <li className="flex items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-fill text-[13px] font-semibold">3</span>
            <span>Open StudyFit from your Home Screen.</span>
          </li>
        </ol>
      ) : canInstall ? (
        <p className="text-[14px] leading-relaxed text-muted">Your browser can add StudyFit as an app. It takes a second and you can remove it any time.</p>
      ) : (
        <p className="text-[14px] leading-relaxed text-muted">Use your browser’s menu and choose “Install app” or “Add to Home screen”.</p>
      )}
    </Sheet>
  );
}

/** A slim, persistent banner in demo mode (not a modal). */
export function DemoBanner() {
  const { mode, actions } = useStudyFit();
  if (mode !== 'demo' || !isSupabaseConfigured) return null;
  return (
    <div className="mb-3 mt-2 flex items-center gap-3 rounded-2xl border border-hairline bg-surface px-4 py-2.5 text-[13px] lg:mt-6">
      <span className="size-2 shrink-0 rounded-full bg-brand" aria-hidden />
      <span className="min-w-0 flex-1 text-muted">You’re exploring a demo. Nothing here is saved to an account.</span>
      <button type="button" onClick={() => void actions.signOut()} className="shrink-0 font-semibold text-ink underline-offset-4 hover:underline">
        Sign in
      </button>
    </div>
  );
}
