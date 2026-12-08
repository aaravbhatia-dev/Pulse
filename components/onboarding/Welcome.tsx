'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ActivityRings, RING_STYLES } from '@/components/rings/ActivityRings';
import { Button } from '@/components/ui/Button';
import { DURATION, EASE_STANDARD, SPRING } from '@/lib/motion';

/**
 * First launch: the three rings draw in and settle, then one headline and one button.
 * The signature moment; everything else stays quiet.
 */
export function WelcomeIntro({ onStart, onSignIn }: { onStart: () => void; onSignIn?: () => void }) {
  const reduce = useReducedMotion();
  const [filled, setFilled] = useState(Boolean(reduce));

  useEffect(() => {
    if (reduce) return;
    const id = window.setTimeout(() => setFilled(true), 250);
    return () => window.clearTimeout(id);
  }, [reduce]);

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-canvas px-6 py-12">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(45% 35% at 50% 18%, rgba(59,130,246,0.14), transparent 70%)' }} />
      <div className="relative flex w-full max-w-sm flex-col items-center text-center">
        <motion.div
          initial={reduce ? false : { scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ ...SPRING.gentle, delay: 0.05 }}
        >
          <ActivityRings
            size={176}
            rings={[
              { id: 'focus', value: filled ? 1 : 0, ...RING_STYLES.focus },
              { id: 'syllabus', value: filled ? 1 : 0, ...RING_STYLES.syllabus },
              { id: 'wellness', value: filled ? 1 : 0, ...RING_STYLES.wellness },
            ]}
          />
        </motion.div>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: DURATION.slow, ease: EASE_STANDARD, delay: reduce ? 0 : 1.1 }}
          className="mt-10 w-full"
        >
          <h1 className="font-display text-[34px] font-semibold leading-tight tracking-tight text-ink">Study like an athlete.</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">Close three rings a day: focus, syllabus and wellness. Peak on exam day.</p>
          <Button variant="primary" size="lg" className="mt-10 w-full" iconRight={ArrowRight} onClick={onStart}>
            Get started
          </Button>
          {onSignIn ? (
            <button type="button" onClick={onSignIn} className="mt-4 text-[14px] font-medium text-muted transition hover:text-ink">
              I already have an account
            </button>
          ) : null}
        </motion.div>
      </div>
    </main>
  );
}
