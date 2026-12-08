import type { Metadata } from 'next';
import { WorksheetPrint } from '@/components/questions/WorksheetPrint';

export const metadata: Metadata = { title: 'Worksheet' };

export default function WorksheetPage() {
  return <WorksheetPrint />;
}
