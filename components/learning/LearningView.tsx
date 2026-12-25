'use client';

import { motion } from 'framer-motion';
import { Dumbbell, GraduationCap } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/shell/PageHeader';
import { Card } from '@/components/ui/Card';

/** Learning tab: a placeholder until the feature ships. */
export function LearningView() {
  return (
    <>
      <PageHeader eyebrow="Something new" title="Learning" />
      <Card className="overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[#A78BFA]/20 blur-3xl" />
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          className="relative flex flex-col items-center gap-4 px-2 py-12 text-center sm:py-16"
        >
          <span className="grid size-16 place-items-center rounded-[22px] bg-[#A78BFA]/15 text-[#A78BFA]">
            <GraduationCap className="size-8" strokeWidth={2} aria-hidden />
          </span>
          <span className="rounded-full border border-[#A78BFA]/40 bg-[#A78BFA]/10 px-3 py-1 text-[12px] font-semibold text-ink">Coming soon</span>
          <h2 className="type-sport text-[30px] text-ink sm:text-[36px]">Learning is almost here</h2>
          <p className="max-w-sm text-[15px] leading-relaxed text-muted">We’re putting the finishing touches on it. Check back later today.</p>
          <Link
            href="/training"
            className="mt-2 inline-flex items-center gap-2 rounded-2xl border border-hairline bg-fill px-4 py-2.5 text-[14px] font-semibold text-ink transition-colors hover:bg-ink/[0.06]"
          >
            <Dumbbell className="size-4" aria-hidden />
            Train in the meantime
          </Link>
        </motion.div>
      </Card>
    </>
  );
}
