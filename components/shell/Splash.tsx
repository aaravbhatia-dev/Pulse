'use client';

import { motion } from 'framer-motion';
import { MiniRings } from '@/components/rings/ActivityRings';
import { Sparkles, TrackLanes } from '@/components/ui/Motifs';

/**
 * Branded loading state (Phase 8C, matches the FINAL loading template): the rings draw in
 * over the aurora glow, track lanes and graph-paper grid; the tagline sits on a
 * highlighter stroke. Replaces any blank screen or generic spinner.
 */
export function Splash({ label = 'Warming up' }: { label?: string }) {
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-canvas" role="status" aria-label={`StudyFit: ${label}`}>
      <div className="motif-aurora" aria-hidden />
      <div className="motif-graph-paper" aria-hidden />
      <TrackLanes className="-left-16 top-20 w-[340px]" />
      <Sparkles />
      <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }} className="relative z-10 flex flex-col items-center gap-7">
        <MiniRings focus={0.72} syllabus={0.65} wellness={0.6} size={168} />
        <div className="flex flex-col items-center gap-4">
          <p className="type-sport text-[44px] leading-none text-ink">
            StudyFit
          </p>
          <p className="motif-highlighter text-[15px] font-bold text-ink">Study like an athlete</p>
          <p className="text-[13px] text-muted">{label}…</p>
        </div>
      </motion.div>
    </div>
  );
}
