import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-6 text-center">
      <div>
        <p className="text-sm font-medium tabular-nums text-faint">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">This page skipped training.</h1>
        <p className="mt-2 text-sm text-muted">It doesn’t exist, but your rings do.</p>
        <Link
          href="/today"
          className="mt-6 inline-flex h-10 items-center rounded-xl bg-ink px-4 text-sm font-medium text-canvas transition hover:opacity-90"
        >
          Back to Today
        </Link>
      </div>
    </main>
  );
}
