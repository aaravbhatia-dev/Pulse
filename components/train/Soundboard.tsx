'use client';

import { motion } from 'framer-motion';
import { CloudRain, Headphones, Radio, Volume2, VolumeX, Waves, type LucideIcon } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/Card';
import { Slider } from '@/components/ui/Slider';
import type { AmbientKind } from '@/hooks/useAmbientSound';
import { cn } from '@/lib/cn';
import { useAmbient } from './AmbientProvider';

export const SOUNDS: { kind: AmbientKind; label: string; detail: string; icon: LucideIcon }[] = [
  { kind: 'brown', label: 'Brown Noise', detail: 'Deep, even rumble', icon: Waves },
  { kind: 'rain', label: 'Soft Rain', detail: 'Window-side drizzle', icon: CloudRain },
  { kind: 'drone', label: 'Deep Focus', detail: 'Low drone · 4 Hz beat', icon: Radio },
];

export function SoundToggles({ compact = false }: { compact?: boolean }) {
  const ambient = useAmbient();
  return (
    <div className={cn('grid gap-2', compact ? 'grid-cols-3' : 'grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3')}>
      {SOUNDS.map((sound) => {
        const Icon = sound.icon;
        const on = ambient.kind === sound.kind;
        return (
          <motion.button
            key={sound.kind}
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => ambient.toggle(sound.kind)}
            aria-pressed={on}
            disabled={!ambient.supported}
            className={cn(
              'flex items-center gap-3 rounded-2xl border p-3 text-left transition-colors disabled:opacity-40',
              compact && 'flex-col justify-center gap-1.5 p-2.5 text-center',
              on ? 'border-focus/50 bg-focus/[0.12]' : 'border-hairline bg-fill hover:bg-ink/[0.05]',
            )}
          >
            <span className={cn('relative grid size-9 shrink-0 place-items-center rounded-xl', on ? 'bg-focus text-white' : 'bg-ink/[0.06] text-muted')}>
              <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />
              {on ? (
                <span className="absolute -right-0.5 -top-0.5 flex size-2.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-focus opacity-60" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-focus" />
                </span>
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-ink">{sound.label}</span>
              {!compact ? <span className="block text-[12px] text-muted">{sound.detail}</span> : null}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

export function VolumeControl() {
  const ambient = useAmbient();
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => ambient.setVolume(ambient.volume > 0 ? 0 : 0.6)}
        className="text-muted transition hover:text-ink"
        aria-label={ambient.volume > 0 ? 'Mute' : 'Unmute'}
      >
        {ambient.volume > 0 ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
      </button>
      <Slider value={Math.round(ambient.volume * 100)} min={0} max={100} onChange={(v) => ambient.setVolume(v / 100)} ariaLabel="Ambient volume" />
      <span className="w-9 text-right text-[12px] tabular-nums text-muted">{Math.round(ambient.volume * 100)}%</span>
    </div>
  );
}

export function Soundboard() {
  const ambient = useAmbient();
  return (
    <Card>
      <CardHeader icon={Headphones} iconColor="#3B82F6" eyebrow="Synthesised live · no downloads" title="Ambient Soundboard" />
      {ambient.supported ? (
        <>
          <SoundToggles />
          <div className="mt-4">
            <VolumeControl />
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-faint">Headphones recommended for Deep Focus: the 110/114 Hz pair creates a gentle 4 Hz binaural beat.</p>
        </>
      ) : (
        <p className="text-sm text-muted">This browser doesn’t support the Web Audio API.</p>
      )}
    </Card>
  );
}
