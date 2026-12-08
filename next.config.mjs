/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true },
  // Old routes: Train → Practice → Training. Query strings (?mode=drill&subject=0625) carry over.
  async redirects() {
    return [
      { source: '/train', destination: '/training', permanent: false },
      { source: '/practice', destination: '/training', permanent: false },
      { source: '/practice/questions', destination: '/training', permanent: false },
      { source: '/practice/questions/worksheet', destination: '/training/worksheet', permanent: false },
      // Wellness moved: the check-in lives on Today, trends in Progress.
      { source: '/wellness', has: [{ type: 'query', key: 'checkin', value: '1' }], destination: '/today?checkin=1', permanent: false },
      { source: '/wellness', destination: '/progress?view=wellness', permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.json',
        headers: [{ key: 'Content-Type', value: 'application/manifest+json; charset=utf-8' }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
