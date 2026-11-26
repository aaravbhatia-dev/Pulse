'use client';

import { useEffect } from 'react';
import { initInstallCapture } from '@/lib/pwa';

/** Registers the PWA service worker in production; cleans up stale workers in development. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    initInstallCapture();
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        registrations.forEach((registration) => registration.unregister());
      });
      return;
    }
    const register = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Registration failures (private mode, blocked storage) are non-fatal.
      });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }, []);
  return null;
}
