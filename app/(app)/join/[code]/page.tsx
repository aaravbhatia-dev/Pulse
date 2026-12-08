import type { Metadata } from 'next';
import { JoinView } from '@/components/squads/JoinView';

type Params = Promise<{ code: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { code } = await params;
  return {
    title: 'Join my StudyFit squad',
    description: `Study like an athlete with friends. Squad code ${code.toUpperCase().slice(0, 12)}.`,
    openGraph: { title: 'Join my StudyFit squad', description: 'Activity rings, focus sessions and a squad leaderboard for IGCSE.', siteName: 'StudyFit', images: [{ url: '/icons/icon-512.png', width: 512, height: 512 }] },
  };
}

export default async function JoinPage({ params }: { params: Params }) {
  const { code } = await params;
  return <JoinView code={code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)} />;
}
