import { RING_STYLES, type RingId } from '@/components/rings/ActivityRings';
import type { ISODate } from '@/lib/types';

// ─────────────────────────────────────────────────────────────────────────────
// Instagram Story card generator: a 1080×1920 PNG drawn with the HTML5 canvas
// API (no libraries). Mobile browsers hand the file to the native share sheet,
// where the student picks Instagram → Story. Desktop gets a download instead.
// ─────────────────────────────────────────────────────────────────────────────

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
export const STORY_FILE_NAME = 'studyfit-rings.png';

export interface StoryStats {
  date: ISODate;
  displayName: string;
  /** Ring completion as a fraction of goal (1 = closed; can exceed 1). */
  focus: number;
  syllabus: number;
  wellness: number;
  focusMinutes: number;
  topicsMastered: number;
  streak: number;
  weeklyXp: number;
}

const BG = '#09090B';
const INK = '#FAFAFA';
const MUTED = '#A1A1AA';
const FAINT = '#71717A';
const BRAND = '#FF5A36';
const CARD = 'rgba(255,255,255,0.045)';
const CARD_STROKE = 'rgba(255,255,255,0.08)';

// Lucide icon outlines (24×24 viewBox), drawn with Path2D.
const ICONS = {
  timer: 'M10 2h4 M12 14l3-3 M20 14a8 8 0 1 1-16 0a8 8 0 1 1 16 0',
  cap: 'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z M22 10v6 M6 12.5V16a6 3 0 0 0 12 0v-3.5',
  flame:
    'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z',
  zap: 'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z',
} as const;

const RING_ORDER: RingId[] = ['focus', 'syllabus', 'wellness'];

function fontStacks(): { body: string; display: string } {
  const fallback = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  if (typeof window === 'undefined') return { body: fallback, display: fallback };
  const root = getComputedStyle(document.documentElement);
  const body = root.getPropertyValue('--font-body').trim();
  const heading = root.getPropertyValue('--font-heading').trim();
  return {
    body: body ? `${body}, ${fallback}` : fallback,
    display: heading ? `${heading}, ${fallback}` : fallback,
  };
}

async function ensureFonts(fonts: { body: string; display: string }): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load(`700 64px ${fonts.display}`),
      document.fonts.load(`600 64px ${fonts.body}`),
      document.fonts.load(`500 32px ${fonts.body}`),
    ]);
    await document.fonts.ready;
  } catch {
    // Falls back to system fonts; the card still renders.
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, alpha: number): void {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, hexToRgba(color, alpha));
  gradient.addColorStop(1, hexToRgba(color, 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** Graph-paper grid (study motif): faint dots every 54px. */
function drawGraphPaper(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 27; y < h; y += 54) {
    for (let x = 27; x < w; x += 54) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Track lanes (gym motif): two diagonal lane lines with distance ticks, top-left. */
function drawTrackLanes(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.translate(-150, 300);
  ctx.rotate((-20 * Math.PI) / 180);
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(620, 0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.beginPath();
  ctx.moveTo(0, 100);
  ctx.lineTo(620, 100);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  for (const x of [330, 450, 570]) {
    ctx.beginPath();
    ctx.moveTo(x, -18);
    ctx.lineTo(x, 18);
    ctx.stroke();
  }
  ctx.restore();
}

function hexToRgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const n = parseInt(value.length === 3 ? value.replace(/(.)/g, '$1$1') : value, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function drawIcon(ctx: CanvasRenderingContext2D, path: string, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  const k = size / 24;
  ctx.scale(k, k);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(path));
  ctx.restore();
}

function drawRings(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  stroke: number,
  gap: number,
  values: Record<RingId, number>,
): void {
  RING_ORDER.forEach((id, index) => {
    const style = RING_STYLES[id];
    const r = outerRadius - stroke / 2 - index * (stroke + gap);
    const value = Math.max(0, Number.isFinite(values[id]) ? values[id] : 0);
    const first = Math.min(1, value);
    const lap = Math.min(1, Math.max(0, value - 1));
    const start = -Math.PI / 2;

    ctx.lineWidth = stroke;
    ctx.lineCap = 'round';
    ctx.strokeStyle = hexToRgba(style.color, 0.18);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    if (first > 0.001) {
      const gradient = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      gradient.addColorStop(0, style.from);
      gradient.addColorStop(1, style.to);
      ctx.save();
      ctx.shadowColor = hexToRgba(style.color, 0.55);
      ctx.shadowBlur = first >= 1 ? 36 : 0;
      ctx.strokeStyle = gradient;
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, start + Math.PI * 2 * first);
      ctx.stroke();
      ctx.restore();
    }
    if (lap > 0) {
      // Overachievement lap: same gradient, with a shadowed end cap so the overlap reads like a second lap.
      const end = start + Math.PI * 2 * lap;
      const gradient = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      gradient.addColorStop(0, style.from);
      gradient.addColorStop(1, style.to);
      ctx.save();
      ctx.strokeStyle = gradient;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, end);
      ctx.stroke();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = stroke * 0.35;
      ctx.shadowOffsetX = Math.cos(end + Math.PI / 2) * stroke * 0.12;
      ctx.shadowOffsetY = Math.sin(end + Math.PI / 2) * stroke * 0.12;
      ctx.fillStyle = style.to;
      ctx.beginPath();
      ctx.arc(cx + r * Math.cos(end), cy + r * Math.sin(end), stroke / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
}

function formatStoryDate(date: ISODate): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** Draws the story card. Pass an existing canvas to reuse it. */
export async function renderRingsStory(stats: StoryStats, target?: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const canvas = target ?? document.createElement('canvas');
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser.');
  const fonts = fontStacks();
  await ensureFonts(fonts);

  const W = STORY_WIDTH;
  const values: Record<RingId, number> = { focus: stats.focus, syllabus: stats.syllabus, wellness: stats.wellness };
  const closed = RING_ORDER.filter((id) => values[id] >= 1).length;

  // Background: aurora glow — layered off-centre radial light in the ring colours
  // (Phase 8C motif), not a full gradient wash. Canvas stays obsidian underneath.
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, STORY_HEIGHT);
  glow(ctx, 120, 420, 640, RING_STYLES.syllabus.color, 0.26);
  glow(ctx, 1000, 1700, 640, BRAND, 0.22);
  glow(ctx, 540, 820, 540, RING_STYLES.focus.color, 0.2);
  drawGraphPaper(ctx, W, STORY_HEIGHT);
  drawTrackLanes(ctx);

  // Brand mark + date.
  ctx.textBaseline = 'alphabetic';
  drawRings(ctx, 118, 192, 36, 9, 3, { focus: 0.82, syllabus: 0.7, wellness: 0.88 });
  ctx.fillStyle = INK;
  ctx.font = `800 56px ${fonts.display}`;
  ctx.textAlign = 'left';
  ctx.fillText('StudyFit', 172, 212);
  ctx.fillStyle = MUTED;
  ctx.font = `500 32px ${fonts.body}`;
  ctx.textAlign = 'right';
  ctx.fillText(formatStoryDate(stats.date), W - 84, 208);

  // Headline.
  const firstName = stats.displayName.trim().split(/\s+/)[0] || 'My';
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = `700 76px ${fonts.display}`;
  ctx.fillText(closed === 3 ? 'All 3 rings closed' : 'Today’s training', W / 2, 372);
  ctx.fillStyle = MUTED;
  ctx.font = `500 36px ${fonts.body}`;
  ctx.fillText(closed === 3 ? '1.5× Balance Multiplier active' : `${firstName === 'My' ? 'My' : `${firstName}’s`} daily rings`, W / 2, 432);
  // Ring-colour bar under the headline (Phase 8C).
  const bar = ctx.createLinearGradient(W / 2 - 86, 0, W / 2 + 86, 0);
  bar.addColorStop(0, RING_STYLES.focus.color);
  bar.addColorStop(0.5, RING_STYLES.syllabus.color);
  bar.addColorStop(1, RING_STYLES.wellness.color);
  ctx.fillStyle = bar;
  roundRect(ctx, W / 2 - 86, 462, 172, 12, 6);
  ctx.fill();

  // Rings.
  const cx = W / 2;
  const cy = 790;
  drawRings(ctx, cx, cy, 300, 58, 12, values);
  ctx.fillStyle = INK;
  ctx.font = `700 92px ${fonts.display}`;
  ctx.fillText(`${closed}/3`, cx, cy + 22);
  ctx.fillStyle = MUTED;
  ctx.font = `600 26px ${fonts.body}`;
  ctx.fillText('rings closed', cx, cy + 62);

  // Ring legend with exact percentages.
  const colW = (W - 144) / 3;
  RING_ORDER.forEach((id, i) => {
    const style = RING_STYLES[id];
    const x = 72 + colW * i + colW / 2;
    ctx.fillStyle = style.color;
    ctx.beginPath();
    ctx.arc(x - 64, 1170, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = MUTED;
    ctx.font = `600 32px ${fonts.body}`;
    ctx.textAlign = 'left';
    ctx.fillText(style.label, x - 42, 1181);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = `700 70px ${fonts.display}`;
    ctx.fillText(`${Math.round(values[id] * 100)}%`, x, 1258);
  });

  // Telemetry cards.
  const cards: { icon: string; color: string; label: string; value: string; unit: string }[] = [
    { icon: ICONS.timer, color: RING_STYLES.focus.color, label: 'Focus minutes', value: String(stats.focusMinutes), unit: 'min' },
    { icon: ICONS.cap, color: RING_STYLES.syllabus.color, label: 'Topics mastered', value: String(stats.topicsMastered), unit: 'today' },
    { icon: ICONS.flame, color: BRAND, label: 'Current streak', value: String(stats.streak), unit: stats.streak === 1 ? 'day' : 'days' },
    { icon: ICONS.zap, color: RING_STYLES.wellness.color, label: 'Weekly XP', value: stats.weeklyXp.toLocaleString('en-GB'), unit: 'XP' },
  ];
  const cardW = (W - 144 - 24) / 2;
  const cardH = 178;
  cards.forEach((card, i) => {
    const x = 72 + (i % 2) * (cardW + 24);
    const y = 1330 + Math.floor(i / 2) * (cardH + 24);
    roundRect(ctx, x, y, cardW, cardH, 40);
    ctx.fillStyle = CARD;
    ctx.fill();
    ctx.strokeStyle = CARD_STROKE;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Scoreboard chip (Phase 8C motif): a solid top bar in the stat's ring colour.
    ctx.save();
    roundRect(ctx, x, y, cardW, cardH, 40);
    ctx.clip();
    ctx.fillStyle = card.color;
    ctx.fillRect(x, y, cardW, 6);
    ctx.restore();
    drawIcon(ctx, card.icon, x + 36, y + 32, 40, card.color);
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.font = `600 29px ${fonts.body}`;
    ctx.fillText(card.label, x + 90, y + 63);
    ctx.fillStyle = INK;
    ctx.font = `700 68px ${fonts.display}`;
    ctx.fillText(card.value, x + 36, y + 146);
    const valueWidth = ctx.measureText(card.value).width;
    ctx.fillStyle = FAINT;
    ctx.font = `600 30px ${fonts.body}`;
    ctx.fillText(card.unit, x + 36 + valueWidth + 14, y + 146);
  });

  // Footer: one brand-orange pill (dark text for contrast), then the tagline.
  ctx.textAlign = 'center';
  const pillText = stats.streak > 0 ? 'Keep the streak going' : 'Study like an athlete';
  ctx.font = `700 34px ${fonts.body}`;
  const pillW = ctx.measureText(pillText).width + 112;
  roundRect(ctx, (W - pillW) / 2, 1746, pillW, 92, 46);
  ctx.fillStyle = BRAND;
  ctx.fill();
  ctx.fillStyle = BG;
  ctx.fillText(pillText, W / 2, 1804);
  ctx.fillStyle = FAINT;
  ctx.font = `500 28px ${fonts.body}`;
  ctx.fillText('StudyFit · Peak on exam day', W / 2, 1888);

  return canvas;
}

export function canvasToFile(canvas: HTMLCanvasElement, name: string = STORY_FILE_NAME): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not create the image.'));
        return;
      }
      resolve(new File([blob], name, { type: 'image/png', lastModified: Date.now() }));
    }, 'image/png');
  });
}

/** True where the browser can hand an image file to the native share sheet (iOS/Android). */
export function canShareStory(file: File): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export type ShareResult = 'shared' | 'cancelled' | 'unsupported' | 'failed';

/**
 * Opens the native share sheet with the PNG. Call it straight from a tap handler with a
 * file that is already rendered: Safari only allows sharing inside the user's gesture.
 */
export async function shareStory(file: File): Promise<ShareResult> {
  if (!canShareStory(file)) return 'unsupported';
  try {
    await navigator.share({ files: [file], title: 'StudyFit Daily Rings' });
    return 'shared';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    return 'failed';
  }
}

export function downloadStory(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
