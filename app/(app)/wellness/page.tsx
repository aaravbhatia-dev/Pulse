import type { Metadata } from 'next';
import { WellnessView } from '@/components/wellness/WellnessView';

export const metadata: Metadata = { title: 'Wellness' };

export default function WellnessPage() {
  return <WellnessView />;
}
