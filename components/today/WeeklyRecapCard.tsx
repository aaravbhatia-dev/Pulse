'use client';

import { Share2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { addDays, formatDayMonth, formatWeekday, startOfWeek } from '@/lib/dates';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { topicLabel } from '@/lib/syllabus';
import { canvasToFile, canShareStory, downloadStory } from '@/utils/instagramShare';

const DISMISS_KEY = 'studyfit_recap_dismissed_v1';

interface Recap {
  weekStart: string;
  minutes: number;
  ringsClosedDays: number;
  bestDay: { date: string; minutes: number } | null;
  papers: number;
  topTopic: string | null;
  xp: number;
}

/**
 * Monday's recap of last week: minutes, days with all rings closed, best day, papers done and the
 * topic you trained most. Shown Monday to Wednesday until dismissed; shares as an image.
 */
export function WeeklyRecapCard() {
  const { data, metrics } = useStudyFitData();
  const toast = useToast();
  const today = metrics.today;
  const lastWeekStart = addDays(startOfWeek(today), -7);
  const dayOfWeek = new Date(`${today}T12:00:00`).getDay(); // 1 = Monday
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(DISMISS_KEY) === lastWeekStart);
    } catch {
      setDismissed(false);
    }
  }, [lastWeekStart]);

  const recap = useMemo<Recap>(() => {
    let minutes = 0;
    let ringsClosedDays = 0;
    let xp = 0;
    let bestDay: Recap['bestDay'] = null;
    for (let i = 0; i < 7; i += 1) {
      const date = addDays(lastWeekStart, i);
      const day = metrics.index.get(date);
      minutes += day.focusMinutes;
      xp += day.xp;
      if (day.allClosed) ringsClosedDays += 1;
      if (day.focusMinutes > 0 && (!bestDay || day.focusMinutes > bestDay.minutes)) bestDay = { date, minutes: day.focusMinutes };
    }
    const lastDay = addDays(lastWeekStart, 6);
    const week = data.sessions.filter((s) => s.date >= lastWeekStart && s.date <= lastDay);
    const byTopic = new Map<string, number>();
    for (const s of week) if (s.topicId) byTopic.set(s.topicId, (byTopic.get(s.topicId) ?? 0) + s.actualMinutes);
    const topTopic = [...byTopic.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return { weekStart: lastWeekStart, minutes, ringsClosedDays, bestDay, papers: week.filter((s) => s.intensity === 'match').length, topTopic, xp };
  }, [data.sessions, lastWeekStart, metrics.index]);

  if (dismissed || dayOfWeek < 1 || dayOfWeek > 3 || recap.minutes === 0) return null;

  const hide = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, lastWeekStart);
    } catch {
      // not remembered
    }
    setDismissed(true);
  };

  const share = async () => {
    try {
      const file = await canvasToFile(await renderRecap(recap, data.profile.displayName), 'studyfit-week.png');
      if (canShareStory(file)) {
        await navigator.share({ files: [file], title: 'My StudyFit week' });
      } else {
        downloadStory(file);
        toast('Recap image saved', 'success');
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) toast('Couldn’t make the image.', 'error');
    }
  };

  const hours = Math.floor(recap.minutes / 60);
  const mins = recap.minutes % 60;
  return (
    <Card className="relative overflow-hidden">
      <button type="button" onClick={hide} aria-label="Hide weekly recap" className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-faint hover:text-ink">
        <X className="size-4" aria-hidden />
      </button>
      <p className="text-[13px] text-muted">
        Your week · {formatDayMonth(lastWeekStart)} to {formatDayMonth(addDays(lastWeekStart, 6))}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat value={hours > 0 ? `${hours}h ${mins}m` : `${mins}m`} label="focused" color="#3B82F6" />
        <Stat value={`${recap.ringsClosedDays}/7`} label="days, all rings" color="#10B981" />
        <Stat value={String(recap.papers)} label={recap.papers === 1 ? 'paper' : 'papers'} color="#F59E0B" />
        <Stat value={recap.xp.toLocaleString()} label="XP" color="#FF5A36" />
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-muted">
        {recap.bestDay ? `Best day: ${formatWeekday(recap.bestDay.date)}, ${recap.bestDay.minutes} min.` : ''}
        {recap.topTopic ? ` Most trained: ${topicLabel(recap.topTopic)}.` : ''}
      </p>
      <Button variant="secondary" size="sm" icon={Share2} className="mt-4" onClick={() => void share()}>
        Share my week
      </Button>
    </Card>
  );
}

/** Phase 8C scoreboard chip: raised tile, solid top bar in the stat's ring colour. */
function Stat({ value, label, color }: { value: string; label: string; color: string }) {
  return (
    <div className="motif-scoreboard-chip px-3.5 pb-3 pt-4" style={{ ['--chip-color' as string]: color }}>
      <p className="type-score text-[30px] text-ink">{value}</p>
      <p className="mt-1 text-[12px] text-faint">{label}</p>
    </div>
  );
}

function recapGlow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, alpha: number): void {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  const n = parseInt(color.replace('#', ''), 16);
  const rgba = (a: number) => `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  gradient.addColorStop(0, rgba(alpha));
  gradient.addColorStop(1, rgba(0));
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

async function renderRecap(recap: Recap, name: string): Promise<HTMLCanvasElement> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  const root = getComputedStyle(document.documentElement);
  const heading = root.getPropertyValue('--font-heading').trim() || 'sans-serif';
  const body = root.getPropertyValue('--font-body').trim() || 'sans-serif';
  try {
    await document.fonts.load(`800 120px ${heading}`);
  } catch {
    // fall back to the system font
  }
  // Aurora glow background (Phase 8C motif) — the same off-centre, ring-coloured
  // treatment as the Instagram story card, not a full gradient wash.
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, W, H);
  recapGlow(ctx, 60, H - 120, 520, '#3B82F6', 0.22);
  recapGlow(ctx, W - 80, 160, 480, '#F59E0B', 0.18);
  const rings = ['#3B82F6', '#10B981', '#F59E0B'];
  rings.forEach((color, i) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 26;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(W - 170, 190, 120 - i * 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, 0.4 + recap.ringsClosedDays / 7));
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#A1A1AA';
  ctx.font = `600 40px ${body}`;
  ctx.fillText(`${name || 'My'} week on StudyFit`, 80, 150);
  ctx.fillStyle = '#FAFAFA';
  ctx.font = `800 72px ${heading}`;
  ctx.fillText(`Week of ${formatDayMonth(recap.weekStart)}`, 80, 240);
  const stats: [string, string, string][] = [
    [`${Math.floor(recap.minutes / 60)}h ${recap.minutes % 60}m`, 'focused', '#3B82F6'],
    [`${recap.ringsClosedDays}/7`, 'days with all rings closed', '#10B981'],
    [String(recap.papers), recap.papers === 1 ? 'paper done' : 'papers done', '#F59E0B'],
    [recap.xp.toLocaleString(), 'XP earned', '#FF5A36'],
  ];
  stats.forEach(([value, label, color], i) => {
    const y = 470 + i * 190;
    // Scoreboard chip (Phase 8C motif): a short colour tick instead of a plain row.
    ctx.fillStyle = color;
    ctx.fillRect(80, y - 34, 8, 44);
    ctx.fillStyle = '#FAFAFA';
    ctx.font = `800 132px ${heading}`;
    ctx.fillText(value, 108, y);
    ctx.fillStyle = '#A1A1AA';
    ctx.font = `500 38px ${body}`;
    ctx.fillText(label, 108, y + 52);
  });
  ctx.fillStyle = '#FF5A36';
  ctx.font = `700 40px ${heading}`;
  ctx.fillText('Study like an athlete.', 80, H - 90);
  return canvas;
}
