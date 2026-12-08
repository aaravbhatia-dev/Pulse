'use client';

import { BarChart3, Cloud, Compass, Download, FileDown, HardDrive, LogOut, Moon, PartyPopper, RotateCcw, Share, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Field, Input } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Slider } from '@/components/ui/Slider';
import { useToast } from '@/components/ui/Toast';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { cancelDeletion, deletionStatus, downloadJson, exportCloudData, exportDemoData, requestDeletion } from '@/lib/account';
import { AVATAR_COLORS, FOCUS_GOAL_PRESETS, SERIES_META } from '@/lib/constants';
import { isSeriesOpen, nextSeriesYear, openSeriesIn, seriesLabel, seriesYearOptions, todayISO } from '@/lib/dates';
import { promptInstall, useInstallPrompt } from '@/lib/pwa';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { useShell } from './ShellContext';
import { hapticsEnabled, setHapticsEnabled } from '@/lib/motion';
import { setSoundsEnabled, soundsEnabled } from '@/lib/sound';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { SUBJECT_CODES, SUBJECTS } from '@/lib/syllabus';
import type { ExamSeries, SubjectCode } from '@/lib/types';

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, mode, email, userId, actions } = useStudyFit();
  const toast = useToast();
  const admin = useIsAdmin(userId, mode === 'cloud');
  const [deleteAt, setDeleteAt] = useState<string | null>(null);
  const [dataBusy, setDataBusy] = useState(false);
  const { canInstall, installed, ios } = useInstallPrompt();
  const { openTour } = useShell();
  const [haptics, setHaptics] = useState(false);
  const [sounds, setSounds] = useState(false);
  const profile = data?.profile;
  const [name, setName] = useState('');
  const [color, setColor] = useState(AVATAR_COLORS[0]);
  const [subjects, setSubjects] = useState<SubjectCode[]>([]);
  const [series, setSeries] = useState<ExamSeries>('may_june');
  const [year, setYear] = useState(() => nextSeriesYear('may_june'));
  const [goal, setGoal] = useState(90);

  useEffect(() => {
    if (!open || !profile) return;
    setName(profile.displayName);
    setColor(profile.avatarColor);
    setSubjects(profile.subjects);
    setSeries(profile.examSeries);
    // A target series that has already finished rolls forward to its next sitting.
    setYear(isSeriesOpen(profile.examSeries, profile.examYear) ? profile.examYear : nextSeriesYear(profile.examSeries));
    setGoal(profile.dailyFocusGoal);
    setHaptics(hapticsEnabled());
    setSounds(soundsEnabled());
    const supabase = getSupabaseBrowserClient();
    if (mode === 'cloud' && supabase) {
      deletionStatus(supabase).then(setDeleteAt, () => setDeleteAt(null));
    }
    // Load the saved profile each time settings open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!profile) return null;

  const yearOptions = seriesYearOptions();

  const dirty =
    name.trim() !== profile.displayName ||
    color !== profile.avatarColor ||
    series !== profile.examSeries ||
    year !== profile.examYear ||
    goal !== profile.dailyFocusGoal ||
    subjects.join() !== profile.subjects.join();

  const downloadMyData = async () => {
    const stamp = todayISO();
    try {
      setDataBusy(true);
      const supabase = getSupabaseBrowserClient();
      const payload = mode === 'cloud' && supabase && userId ? await exportCloudData(supabase, userId) : exportDemoData(data!);
      downloadJson(`studyfit-data-${stamp}.json`, payload);
      toast('Your data is downloading.', 'success');
    } catch (error) {
      toast(`Couldn't export your data. ${error instanceof Error ? error.message : ''}`, 'error');
    } finally {
      setDataBusy(false);
    }
  };

  const scheduleDeletion = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    try {
      const when = await requestDeletion(supabase);
      setDeleteAt(when);
      toast(`Your account will be deleted on ${new Date(when).toLocaleDateString()}. You can cancel until then.`, 'default');
    } catch (error) {
      toast(`Couldn't schedule deletion. ${error instanceof Error ? error.message : ''}`, 'error');
    }
  };

  const keepAccount = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    try {
      await cancelDeletion(supabase);
      setDeleteAt(null);
      toast('Deletion cancelled. Your account stays.', 'success');
    } catch (error) {
      toast(`Couldn't cancel. ${error instanceof Error ? error.message : ''}`, 'error');
    }
  };

  const save = () => {
    actions.updateProfile({
      displayName: name.trim().slice(0, 40) || profile.displayName,
      avatarColor: color,
      subjects: subjects.length > 0 ? subjects : profile.subjects,
      examSeries: series,
      examYear: isSeriesOpen(series, year) ? year : nextSeriesYear(series, todayISO()),
      dailyFocusGoal: goal,
    });
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Settings"
      description={mode === 'cloud' && email ? `Signed in as ${email}` : 'Demo mode: everything is stored on this device.'}
      footer={
        <Button variant="primary" className="w-full" disabled={!dirty || subjects.length === 0} onClick={save}>
          Save changes
        </Button>
      }
    >
      <div className="space-y-6">
        <section className="space-y-4">
          <Field label="Display name">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          </Field>
          <div>
            <p className="mb-2 text-[13px] font-medium text-muted">Avatar colour</p>
            <div className="flex flex-wrap gap-2">
              {AVATAR_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Avatar colour ${swatch}`}
                  aria-pressed={color === swatch}
                  className="size-9 rounded-full transition-transform hover:scale-105"
                  style={{ backgroundColor: swatch, boxShadow: color === swatch ? `0 0 0 2px var(--elevated), 0 0 0 4px ${swatch}` : undefined }}
                />
              ))}
            </div>
          </div>
        </section>

        <section>
          <p className="mb-2 text-[13px] font-medium text-muted">Appearance</p>
          <Segmented
            ariaLabel="Theme"
            value={profile.theme}
            onChange={(theme) => actions.updateProfile({ theme })}
            options={[
              { value: 'dark', label: 'Dark', icon: Moon },
              { value: 'light', label: 'Light', icon: Sun },
            ]}
          />
          <Segmented
            className="mt-2"
            size="sm"
            ariaLabel="Vibration feedback"
            value={haptics ? 'on' : 'off'}
            onChange={(value) => {
              setHapticsEnabled(value === 'on');
              setHaptics(value === 'on');
            }}
            options={[
              { value: 'on', label: 'Vibration on' },
              { value: 'off', label: 'Vibration off' },
            ]}
          />
          <Segmented
            className="mt-2"
            size="sm"
            ariaLabel="Interface sounds"
            value={sounds ? 'on' : 'off'}
            onChange={(value) => {
              setSoundsEnabled(value === 'on');
              setSounds(value === 'on');
            }}
            options={[
              { value: 'off', label: 'Sounds off' },
              { value: 'on', label: 'Sounds on' },
            ]}
          />
        </section>

        <section>
          <p className="mb-2 text-[13px] font-medium text-muted">Subjects</p>
          <div className="flex flex-wrap gap-2">
            {SUBJECT_CODES.map((code) => (
              <Chip
                key={code}
                selected={subjects.includes(code)}
                color={SUBJECTS[code].color}
                onClick={() => setSubjects((current) => (current.includes(code) ? current.filter((c) => c !== code) : [...current, code]))}
              >
                {SUBJECTS[code].short} <span className="tabular-nums text-faint">{code}</span>
              </Chip>
            ))}
          </div>
          {subjects.length === 0 ? <p className="mt-2 text-[12px] text-red-500">Pick at least one subject.</p> : null}
        </section>

        <section>
          <p className="mb-2 text-[13px] font-medium text-muted">
            Exam series · <span className="tabular-nums text-ink">{seriesLabel(series, year)}</span>
          </p>
          <Segmented
            ariaLabel="Exam year"
            size="sm"
            value={String(year)}
            onChange={(value) => {
              const next = Number(value);
              setYear(next);
              const open = openSeriesIn(next, series);
              if (open) setSeries(open);
            }}
            options={yearOptions.map((option) => ({ value: String(option), label: String(option) }))}
          />
          <Segmented
            className="mt-2"
            ariaLabel="Exam series"
            value={series}
            onChange={(next) => {
              setSeries(next);
              if (!isSeriesOpen(next, year)) setYear(nextSeriesYear(next));
            }}
            options={(Object.keys(SERIES_META) as ExamSeries[]).map((key) => ({ value: key, label: SERIES_META[key].label }))}
          />
        </section>

        <section>
          <p className="mb-2 text-[13px] font-medium text-muted">
            Daily Focus Ring goal · <span className="tabular-nums text-ink">{goal} min</span>
          </p>
          <div className="mb-3 flex gap-2">
            {FOCUS_GOAL_PRESETS.map((preset) => (
              <Chip key={preset} selected={goal === preset} color="#3B82F6" onClick={() => setGoal(preset)}>
                <span className="tabular-nums">{preset}m</span>
              </Chip>
            ))}
          </div>
          <Slider value={goal} min={30} max={240} step={15} onChange={setGoal} ariaLabel="Daily focus goal in minutes" />
        </section>

        <section className="rounded-2xl border border-hairline bg-fill p-4">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            {mode === 'cloud' ? <Cloud className="size-4 text-focus" aria-hidden /> : <HardDrive className="size-4 text-muted" aria-hidden />}
            {mode === 'cloud' ? 'Synced with Supabase' : 'Local demo mode'}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            {mode === 'cloud'
              ? 'Vitals, grades and plans are private to you (row-level security). Squadmates only see your profile, milestones and leaderboard totals.'
              : isSupabaseConfigured
                ? 'Sample data lives in this browser only. Sign in with your school email to sync across devices and join real squads.'
                : 'Sample data lives in this browser only. Add Supabase keys to .env.local to enable accounts, sync and live squads.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {mode === 'demo' ? <ConfirmButton label="Reset demo data" icon={RotateCcw} confirmLabel="Erase & restart?" onConfirm={actions.resetDemo} /> : null}
            {mode === 'cloud' || isSupabaseConfigured ? (
              <Button variant="secondary" size="sm" icon={LogOut} onClick={() => actions.signOut()}>
                {mode === 'cloud' ? 'Sign out' : 'Sign in instead'}
              </Button>
            ) : null}
          </div>
        </section>

        <section className="rounded-2xl border border-hairline bg-fill p-4">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <ShieldCheck className="size-4 text-mastery" aria-hidden /> Privacy & data
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Download everything StudyFit stores about you, or delete your account. <Link href="/privacy" className="text-ink underline underline-offset-2">Read the privacy notice</Link>.
          </p>
          {deleteAt ? (
            <div className="mt-3 rounded-xl bg-red-500/10 p-3 text-[12px] leading-relaxed text-ink">
              Your account and all its data will be deleted on <span className="font-semibold">{new Date(deleteAt).toLocaleDateString()}</span>.
              <Button variant="secondary" size="sm" className="mt-2" onClick={() => void keepAccount()}>
                Keep my account
              </Button>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={FileDown} disabled={dataBusy} onClick={() => void downloadMyData()}>
              {dataBusy ? 'Preparing…' : 'Download my data'}
            </Button>
            {mode === 'cloud' && !deleteAt ? (
              <ConfirmButton label="Delete my account" icon={Trash2} confirmLabel="Delete in 7 days?" onConfirm={() => void scheduleDeletion()} />
            ) : null}
            {admin ? (
              <Link
                href="/admin/metrics"
                onClick={onClose}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-fill px-3 text-[13px] text-ink hover:bg-ink/[0.07]"
              >
                <BarChart3 className="size-4" aria-hidden /> Usage metrics
              </Link>
            ) : null}
            {admin ? (
              <Link
                href="/admin/questions"
                onClick={onClose}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-fill px-3 text-[13px] text-ink hover:bg-ink/[0.07]"
              >
                <ShieldCheck className="size-4" aria-hidden /> Question review
              </Link>
            ) : null}
          </div>
        </section>

        <section className="rounded-2xl border border-hairline bg-fill p-4">
          <p className="text-[13px] font-semibold text-ink">Help</p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">Take the quick tour of StudyFit again, or preview the all-rings-closed celebration.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={Compass} onClick={openTour}>
              Replay tour
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={PartyPopper}
              onClick={() => {
                onClose();
                actions.previewCelebration();
              }}
            >
              Preview Celebration
            </Button>
          </div>
        </section>

        {!installed ? (
          <section className="rounded-2xl border border-hairline bg-fill p-4">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <Download className="size-4 text-brand" aria-hidden /> Install StudyFit
            </p>
            {canInstall ? (
              <Button variant="brand" size="sm" className="mt-3" icon={Download} onClick={() => promptInstall()}>
                Add to home screen
              </Button>
            ) : ios ? (
              <p className="mt-1 text-[12px] leading-relaxed text-muted">
                In Safari, tap <Share className="inline size-3.5 align-[-2px]" aria-label="Share" /> Share, then <span className="font-medium text-ink">Add to Home Screen</span>.
              </p>
            ) : (
              <p className="mt-1 text-[12px] leading-relaxed text-muted">Use your browser menu → Install app / Add to Home screen.</p>
            )}
          </section>
        ) : null}

        <p className="pb-2 text-center text-[11px] text-faint">StudyFit 1.2 · Built for Cambridge IGCSE students · Not affiliated with Cambridge</p>
      </div>
    </Sheet>
  );
}
