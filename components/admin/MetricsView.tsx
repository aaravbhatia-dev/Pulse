'use client';

import { Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

interface Metrics {
  generated_at: string;
  accounts: number;
  onboarded: number;
  squads: number;
  dau: number;
  wau: number;
  mau: number;
  retention_7d: number | null;
  retention_cohort: number;
  sessions_7d: number;
  minutes_7d: number;
  daily: { day: string; active: number }[];
  features_7d: Record<string, number>;
}

const FEATURE_LABELS: Record<string, string> = {
  app_open: 'Opened the app',
  session_saved: 'Saved a study session',
  checkin: 'Did a daily check-in',
  squad_view: 'Opened Squads',
  question_set: 'Practised questions',
  flashcards: 'Reviewed flashcards',
  mock_paper: 'Sat a mock paper',
  worksheet: 'Built a worksheet',
  quiz: 'Played a live quiz',
};

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card className="p-5">
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p className="mt-2 font-display text-[28px] font-semibold tabular-nums text-ink">{value}</p>
      {hint ? <p className="mt-1 text-[12px] text-faint">{hint}</p> : null}
    </Card>
  );
}

export function MetricsView() {
  const { userId, mode } = useStudyFit();
  const admin = useIsAdmin(userId, mode === 'cloud');
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setLoading(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('admin_metrics');
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else setMetrics(data as Metrics);
  }, []);

  useEffect(() => {
    if (admin) void load();
  }, [admin, load]);

  if (!admin) {
    return (
      <>
        <PageHeader eyebrow="Admin" title="Usage metrics" />
        <EmptyState icon={Lock} title="Admins only" body="Ask the app’s administrator to add your account to the admin list." />
      </>
    );
  }

  const last7 = metrics?.daily.slice(-7) ?? [];
  const features = Object.entries(metrics?.features_7d ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Usage metrics"
        actions={
          <Button size="sm" icon={RefreshCw} onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing' : 'Refresh'}
          </Button>
        }
      />
      {error ? <p className="mb-4 rounded-xl bg-red-500/10 p-3 text-[13px] text-ink">{error}</p> : null}
      {metrics ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Active today" value={metrics.dau} />
            <Stat label="Active this week" value={metrics.wau} />
            <Stat label="Active this month" value={metrics.mau} />
            <Stat
              label="Came back within 7 days"
              value={metrics.retention_7d == null ? '—' : `${metrics.retention_7d}%`}
              hint={metrics.retention_cohort > 0 ? `of ${metrics.retention_cohort} new students` : 'Not enough new students yet'}
            />
            <Stat label="Accounts" value={metrics.accounts} hint={`${metrics.onboarded} finished setup`} />
            <Stat label="Squads" value={metrics.squads} />
            <Stat label="Sessions, last 7 days" value={metrics.sessions_7d} />
            <Stat label="Study minutes, last 7 days" value={metrics.minutes_7d.toLocaleString()} />
          </div>

          <Card className="p-5">
            <p className="text-[13px] font-medium text-muted">Active students, last 7 days</p>
            <ul className="mt-3 grid grid-cols-7 gap-2 text-center">
              {last7.map((point) => (
                <li key={point.day} className="rounded-xl bg-fill px-1 py-2">
                  <p className="font-display text-[17px] font-semibold tabular-nums text-ink">{point.active}</p>
                  <p className="mt-0.5 text-[11px] text-faint">
                    {new Date(`${point.day}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}
                  </p>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <p className="text-[13px] font-medium text-muted">Feature use, last 7 days (students)</p>
            {features.length === 0 ? (
              <p className="mt-3 text-[13px] text-faint">No activity yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-hairline">
                {features.map(([event, users]) => (
                  <li key={event} className="flex items-center justify-between py-2.5 text-[14px]">
                    <span className="text-ink">{FEATURE_LABELS[event] ?? event}</span>
                    <span className="tabular-nums text-muted">{users}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <p className="text-[12px] text-faint">
            Totals only, counted once per student per day under a scrambled ID. Updated {new Date(metrics.generated_at).toLocaleString()}.
          </p>
        </div>
      ) : (
        <p className="text-[13px] text-muted">{loading ? 'Loading…' : null}</p>
      )}
    </>
  );
}
