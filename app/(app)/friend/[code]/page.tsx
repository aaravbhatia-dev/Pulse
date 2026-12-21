import type { Metadata } from 'next';
import { FriendInviteView } from '@/components/squads/FriendInviteView';

type Params = Promise<{ code: string }>;

export const metadata: Metadata = {
  title: 'Add me on StudyFit',
  description: 'Study like an athlete with friends: streaks, kudos and focus sessions for IGCSE.',
  openGraph: { title: 'Add me on StudyFit', description: 'Study like an athlete with friends.', siteName: 'StudyFit' },
};

export default async function FriendPage({ params }: { params: Params }) {
  const { code } = await params;
  return <FriendInviteView code={code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)} />;
}
