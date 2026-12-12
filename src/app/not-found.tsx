import Link from "next/link";

/**
 * App-wide 404. Keep calm and mobile-first; no stack or internal paths.
 */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-sm font-semibold uppercase tracking-wide text-brand-muted">
        404
      </p>
      <h1 className="mt-2 font-display text-2xl font-semibold text-ink">
        Page not found
      </h1>
      <p className="mt-2 text-base text-brand-muted">
        That link doesn&apos;t match anything in FoundNearBy.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex h-12 min-h-11 items-center justify-center rounded-full bg-brand px-7 text-sm font-semibold text-lime transition active:scale-[0.98]"
      >
        Back to FoundNearBy
      </Link>
    </main>
  );
}
