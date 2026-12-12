import Link from "next/link";

/**
 * What a Google-powered card shows instead of reading Google while the listing is not verified:
 * no Google call is made, and the owner is pointed at the one step that unlocks it.
 */
export function VerifyFirstNote({ what }: { what: string }) {
  return (
    <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-ink dark:bg-red-950/30">
      Verify your Google profile first, then {what}.{" "}
      <Link href="/dashboard" className="font-semibold underline">
        See what to do
      </Link>
    </p>
  );
}
