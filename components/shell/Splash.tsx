'use client';

import { motion } from 'framer-motion';
import { MiniRings } from '@/components/rings/ActivityRings';

export function Splash({ label = 'Warming up' }: { label?: string }) {
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-canvas">
      {/* Phase 8C branded loading state: aurora glow + track lanes + graph-paper grid. */}
      <div className="motif-aurora" aria-hidden />
      <div className="motif-track-lanes" aria-hidden />
      <div className="motif-graph-paper" aria-hidden />
      <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }} className="relative z-10 flex flex-col items-center">
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}>
          <MiniRings focus={0.82} syllabus={0.7} wellness={0.9} size={72} />
        </motion.div>
        <p className="mt-5 font-display text-xl font-bold text-ink">StudyFit</p>
        <p className="motif-highlighter mt-2 text-[13px] text-muted">{label}…</p>
      </motion.div>
    </div>
  );
}
