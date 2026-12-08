'use client';

import { useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

let cache: { userId: string; result: Promise<boolean> } | null = null;

/**
 * Whether the signed-in student is an admin (private.admins). Only decides what the UI
 * shows; every admin action is checked again on the server.
 */
export function useIsAdmin(userId: string | null, cloud: boolean): boolean {
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!cloud || !userId || !supabase) {
      setAdmin(false);
      return;
    }
    if (cache?.userId !== userId) {
      const result = new Promise<boolean>((resolve) => {
        supabase.rpc('am_i_admin').then(
          ({ data, error }) => resolve(!error && data === true),
          () => resolve(false),
        );
      });
      cache = { userId, result };
    }
    let alive = true;
    cache.result.then((value) => {
      if (alive) setAdmin(value);
    });
    return () => {
      alive = false;
    };
  }, [userId, cloud]);

  return admin;
}
