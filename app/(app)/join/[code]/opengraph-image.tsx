import { inviteImage, OG_SIZE } from '@/lib/ogInvite';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Join my StudyFit squad';

export default function Image() {
  return inviteImage({ chip: 'Squad invite', title: 'Join my StudyFit squad', body: 'Study like an athlete: Cambridge IGCSE prep for Podar.', action: 'Join squad' });
}
