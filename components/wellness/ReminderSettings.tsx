'use client';

import { BellRing, Clock, GlassWater, MoonStar, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Group, MiniSegmented, Row, SwitchRow } from '@/components/training/parts';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { askForDeviceAlerts, deviceAlertsAllowed, deviceAlertsSupported, minutesOf, useWellnessReminderPrefs, WIND_DOWN_MINUTES, type WaterInterval } from '@/lib/wellnessReminders';

function clock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

const timeInput = 'rounded-lg border border-hairline bg-fill px-2 py-1 text-[15px] tabular-nums text-ink';

/** Water and sleep reminder settings. Lives in Progress → Wellness. */
export function ReminderSettings() {
  const [prefs, update] = useWellnessReminderPrefs();
  const toast = useToast();
  const [alerts, setAlerts] = useState<'on' | 'off' | 'unsupported'>('off');

  useEffect(() => {
    setAlerts(!deviceAlertsSupported() ? 'unsupported' : deviceAlertsAllowed() ? 'on' : 'off');
  }, []);

  const allowAlerts = async () => {
    const result = await askForDeviceAlerts();
    if (result === 'granted') {
      setAlerts('on');
      toast('Reminders can now reach you when StudyFit is in the background.', 'success');
    } else if (result === 'denied') toast('Notifications are blocked in your browser settings.', 'default');
  };

  const windDown = clock(minutesOf(prefs.bedtime) - WIND_DOWN_MINUTES);

  return (
    <div className="space-y-4">
      <Group label="Wellness reminders" footer={prefs.water ? `Between ${prefs.dayStart} and ${prefs.sleep ? windDown : '22:00'}. They stop once you reach today’s water goal, and never interrupt a focus session.` : undefined}>
        <SwitchRow icon={GlassWater} tint="#3B82F6" label="Drink water" detail="A gentle nudge to have a glass" checked={prefs.water} onChange={(water) => update({ water })} />
        {prefs.water ? (
          <>
            <Row icon={Clock} tint="#3B82F6" label="Every">
              <MiniSegmented<`${WaterInterval}`>
                ariaLabel="Water reminder interval"
                value={`${prefs.waterEvery}`}
                onChange={(v) => update({ waterEvery: Number(v) as WaterInterval })}
                options={[
                  { value: '60', label: '1 h' },
                  { value: '90', label: '1.5 h' },
                  { value: '120', label: '2 h' },
                ]}
              />
            </Row>
            <Row icon={Sun} tint="#F59E0B" label="Starting from">
              <input type="time" value={prefs.dayStart} onChange={(e) => update({ dayStart: e.target.value || '08:00' })} className={timeInput} aria-label="Water reminders start at" />
            </Row>
          </>
        ) : null}
      </Group>

      <Group footer={prefs.sleep ? `A wind-down nudge at ${windDown}, and a reminder at bedtime if you’re still studying. 8–10 hours a night helps memory and mood.` : undefined}>
        <SwitchRow icon={MoonStar} tint="#8B5CF6" label="Sleep on time" detail="Wind-down and bedtime reminders" checked={prefs.sleep} onChange={(sleep) => update({ sleep })} />
        {prefs.sleep ? (
          <Row icon={Clock} tint="#8B5CF6" label="Bedtime">
            <input type="time" value={prefs.bedtime} onChange={(e) => update({ bedtime: e.target.value || '22:30' })} className={timeInput} aria-label="Bedtime" />
          </Row>
        ) : null}
      </Group>

      {alerts !== 'unsupported' && (prefs.water || prefs.sleep) ? (
        <Group footer={alerts === 'on' ? 'Reminders show as notifications while StudyFit is open in the background. On iPhone, add StudyFit to your Home Screen first.' : 'Without this, reminders appear inside the app while it’s open.'}>
          <Row icon={BellRing} tint="#10B981" label="Device notifications" detail={alerts === 'on' ? 'Allowed on this device' : 'Off'}>
            {alerts === 'on' ? null : (
              <Button variant="secondary" size="sm" onClick={() => void allowAlerts()}>
                Allow
              </Button>
            )}
          </Row>
        </Group>
      ) : null}
    </div>
  );
}
