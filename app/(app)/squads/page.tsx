import type { Metadata } from 'next';
import { SquadsView } from '@/components/squads/SquadsView';

export const metadata: Metadata = { title: 'Squads' };

export default function SquadsPage() {
  return <SquadsView />;
}
