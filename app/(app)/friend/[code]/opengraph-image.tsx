import { inviteImage, OG_SIZE } from '@/lib/ogInvite';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Add me on StudyFit';

export default function Image() {
  return inviteImage({ chip: 'Friend invite', title: 'Add me on StudyFit', body: 'Streaks, kudos and focus sessions for Cambridge IGCSE.', action: 'Add friend' });
}
