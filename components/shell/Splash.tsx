'use client';

import { motion } from 'framer-motion';
import { MiniRings } from '@/components/rings/ActivityRings';

export function Splash({ label = 'Warming up' }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas">
      <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }} className="flex flex-col items-center">
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}>
          <MiniRings focus={0.82} syllabus={0.7} wellness={0.9} size={72} />
        </motion.div>
        <p className="mt-5 font-display text-xl font-bold text-ink">StudyFit</p>
        <p className="mt-1 text-[13px] text-muted">{label}…</p>
      </motion.div>
    </div>
  );
}
