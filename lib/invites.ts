/** Invite links: /join/<code> (squads) and /friend/<code> (friends). The link survives a
 *  sign-in round trip in localStorage. */
const PENDING_KEY = 'studyfit_pending_join_v1';

export function inviteLink(code: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://studyfit-podar.vercel.app';
  return `${origin}/join/${encodeURIComponent(code)}`;
}

export function friendLink(code: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://studyfit-podar.vercel.app';
  return `${origin}/friend/${encodeURIComponent(code)}`;
}

export function rememberPendingJoin(pathname: string | null): void {
  const match = pathname?.match(/^\/(join|friend)\/([A-Za-z0-9]{4,12})\/?$/);
  if (!match) return;
  try {
    window.localStorage.setItem(PENDING_KEY, `/${match[1]}/${match[2].toUpperCase()}`);
  } catch {
    // not remembered
  }
}

/** The invite path to return to after sign-in (e.g. "/join/ABC123"), or null. */
export function readPendingJoin(): string | null {
  try {
    const value = window.localStorage.getItem(PENDING_KEY);
    if (!value) return null;
    // Older versions stored the bare squad code.
    return value.startsWith('/') ? value : `/join/${value}`;
  } catch {
    return null;
  }
}

export function clearPendingJoin(): void {
  try {
    window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // nothing to clear
  }
}
