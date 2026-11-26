'use client';

import { motion } from 'framer-motion';
import { Radio } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { Countdown } from '@/components/ui/Countdown';
import { SubjectBadge } from '@/components/ui/SubjectBadge';
import { MODES } from '@/lib/constants';
import { useSquads } from '@/lib/state/squad-store';
import { useStudyFitData } from '@/lib/state/studyfit-store';

export function PresenceBar() {
  const { presence } = useSquads();
  const { data } = useStudyFitData();
  const myId = data.profile.id;

  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <span className="relative flex size-2.5">
            {presence.length > 0 ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-60" /> : null}
            <span className={`relative inline-flex size-2.5 rounded-full ${presence.length > 0 ? 'bg-brand' : 'bg-faint'}`} />
          </span>
          Studying now
          <span className="tabular-nums text-muted">· {presence.length}</span>
        </p>
        <Radio className="size-4 text-faint" aria-hidden />
      </div>
      {presence.length === 0 ? (
        <p className="text-[13px] text-muted">Nobody’s in a focus session right now. Start one and light up the squad.</p>
      ) : (
        <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 no-scrollbar sm:-mx-5 sm:px-5">
          {presence.map((p) => (
            <motion.div
              key={p.userId}
              layout
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex min-w-[230px] items-center gap-3 rounded-2xl border border-brand/25 bg-brand/[0.06] p-3"
            >
              <Avatar name={p.displayName} color={p.avatarColor} size={40} live />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-ink">{p.userId === myId ? 'You' : p.displayName}</p>
                <div className="mt-1 flex items-center gap-1.5">
                  <SubjectBadge subject={p.subject} withCode={false} />
                  <span className="text-[11px] font-medium text-muted">{MODES[p.intensity].label}</span>
                </div>
                <p className="mt-1 truncate text-[11px] text-faint">
                  {p.title} · <Countdown target={new Date(p.endsAt)} compact className="text-[11px]" /> left
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </Card>
  );
}
