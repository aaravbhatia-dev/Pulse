import type { Metadata, Viewport } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { ServiceWorkerRegister } from '@/components/shell/ServiceWorkerRegister';
import { buildBootScript } from '@/lib/bootScript';
import './globals.css';

// Two families: Inter for body copy, Plus Jakarta Sans (bold weights) for titles,
// scores and timers (the Design System's display voice).
const inter = Inter({ subsets: ['latin'], variable: '--font-body', display: 'swap' });
const plusJakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-heading', display: 'swap', weight: ['600', '700', '800'] });

const DESCRIPTION = 'Study like an athlete. Peak on exam day.';

export const metadata: Metadata = {
  title: { default: 'StudyFit · Study like an athlete', template: '%s · StudyFit' },
  description: `${DESCRIPTION} Daily activity rings, cycle test plans, IGCSE exam countdowns, Focus Lock, recovery guardrails and friend squads.`,
  applicationName: 'StudyFit',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'StudyFit', statusBarStyle: 'black-translucent' },
  openGraph: {
    title: 'StudyFit',
    description: DESCRIPTION,
    siteName: 'StudyFit',
    type: 'website',
  },
  formatDetection: { telephone: false, email: false, address: false },
  icons: {
    icon: [
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  other: {
    'apple-mobile-web-app-capable': 'yes',
    'mobile-web-app-capable': 'yes',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#09090B',
  colorScheme: 'dark light',
};

// Runs before first paint: carries data saved under the app's old name over to the
// studyfit_* keys (once per browser) and applies the saved theme. See lib/bootScript.ts.
const bootScript = buildBootScript();

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${plusJakarta.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        {children}
        <ServiceWorkerRegister />
        {process.env.NODE_ENV === 'production' ? (
          // Vercel Web Analytics: cookieless page views. Does nothing until enabled in the Vercel dashboard.
          <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
        ) : null}
      </body>
    </html>
  );
}
