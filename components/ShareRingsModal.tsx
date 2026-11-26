'use client';

import { Download, Loader2, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { canShareStory, canvasToFile, downloadStory, renderRingsStory, shareStory, type StoryStats } from '@/utils/instagramShare';

type Phase = { kind: 'rendering' } | { kind: 'ready'; file: File; url: string; shareable: boolean } | { kind: 'error'; message: string };

/** Builds today's 1080×1920 story card and hands it to Instagram via the native share sheet. */
export function ShareRingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, metrics } = useStudyFitData();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>({ kind: 'rendering' });
  const generation = useRef(0);
  const stats = metrics.todayStats;

  const story = useMemo<StoryStats>(
    () => ({
      date: metrics.today,
      displayName: data.profile.displayName,
      focus: stats.focusPct,
      syllabus: stats.syllabusPct,
      wellness: stats.wellnessPct,
      focusMinutes: stats.focusMinutes,
      topicsMastered: stats.syllabusReps,
      streak: metrics.streak,
      weeklyXp: metrics.weekly.xp,
    }),
    [metrics.today, data.profile.displayName, stats.focusPct, stats.syllabusPct, stats.wellnessPct, stats.focusMinutes, stats.syllabusReps, metrics.streak, metrics.weekly.xp],
  );

  // Render as soon as the sheet opens, so the share tap can call navigator.share()
  // synchronously inside the user's gesture (required by Safari).
  useEffect(() => {
    if (!open) return;
    const mine = ++generation.current;
    let url: string | null = null;
    setPhase({ kind: 'rendering' });
    (async () => {
      try {
        const canvas = await renderRingsStory(story);
        const file = await canvasToFile(canvas);
        if (generation.current !== mine) return;
        url = URL.createObjectURL(file);
        setPhase({ kind: 'ready', file, url, shareable: canShareStory(file) });
      } catch (error) {
        if (generation.current === mine) setPhase({ kind: 'error', message: error instanceof Error ? error.message : 'Could not draw the image.' });
      }
    })();
    return () => {
      // Keep the preview alive while the sheet animates closed, then free it and reset,
      // unless the sheet has already been reopened (a newer render owns the state).
      const stale = url;
      window.setTimeout(() => {
        if (stale) URL.revokeObjectURL(stale);
        if (generation.current === mine) setPhase({ kind: 'rendering' });
      }, 1500);
    };
  }, [open, story]);

  const share = async () => {
    if (phase.kind !== 'ready') return;
    const result = await shareStory(phase.file);
    if (result === 'shared') {
      toast('Shared. Tag your squad in the story!', 'success');
      onClose();
    } else if (result === 'unsupported' || result === 'failed') {
      downloadStory(phase.file);
      toast('Sharing isn’t available here, so the image was downloaded instead.', 'default');
    }
  };

  const download = () => {
    if (phase.kind !== 'ready') return;
    downloadStory(phase.file);
    toast('Story image saved. Post it from your gallery.', 'success');
  };

  const ready = phase.kind === 'ready';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Share to Instagram Story"
      description={stats.allClosed ? 'All 3 rings closed. Show your squad.' : 'Your rings, streak and XP as a 1080×1920 story card.'}
      footer={
        <div className="flex flex-col gap-2 sm:flex-row">
          {ready && phase.shareable ? (
            <Button variant="brand" size="lg" icon={Share2} className="flex-1" onClick={share}>
              Share to Instagram Story
            </Button>
          ) : null}
          <Button
            variant={ready && phase.shareable ? 'secondary' : 'brand'}
            size="lg"
            icon={Download}
            className="flex-1"
            disabled={!ready}
            onClick={download}
          >
            Download Story Image
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="mx-auto aspect-[9/16] w-full max-w-[250px] overflow-hidden rounded-[22px] border border-hairline bg-[#09090B] shadow-[0_30px_80px_-40px_rgba(0,0,0,0.8)]">
          {phase.kind === 'ready' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={phase.url} alt="Preview of your StudyFit story card" className="size-full object-cover" />
          ) : phase.kind === 'error' ? (
            <div className="grid size-full place-items-center p-6 text-center text-[13px] text-zinc-400">{phase.message}</div>
          ) : (
            <div className="grid size-full place-items-center">
              <Loader2 className="size-6 animate-spin text-zinc-500" aria-label="Drawing your story card" />
            </div>
          )}
        </div>
        <p className="text-center text-[12px] leading-relaxed text-muted">
          {ready && phase.shareable
            ? 'In the share sheet, pick Instagram, then Story.'
            : 'Download the image, then add it to your Instagram Story from your phone’s gallery.'}
        </p>
      </div>
    </Sheet>
  );
}
