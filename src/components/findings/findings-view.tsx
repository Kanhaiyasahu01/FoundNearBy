import { CheckCircle2Icon, LoaderCircleIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FindingsReport } from "@/components/findings/findings-report";
import { primaryButtonClass } from "@/components/forms/field";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { hasConnectedListing } from "@/server/business/connected";
import { needsOnboarding } from "@/server/business/progress";
import { GOOGLE_VERIFY_LISTING_URL } from "@/server/channels/gbp/listing-verification";
import { loadFindings } from "@/server/optimization/findings";
import { googleSearchUrl } from "@/server/optimization/home-model";

/** What the first check looks at, in plain words (the 25 checks fall under these). */
const CHECKED = [
  "Profile and contact details",
  "Categories, services and description",
  "Photos and posts",
  "Reviews and replies",
  "Opening hours and customer actions",
];

function Frame({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-xl">
      <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
      <p className="mt-2 text-sm text-brand-muted">{intro}</p>
      <div className="mt-5">{children}</div>
    </div>
  );
}

/**
 * Your findings: the report an owner sees right after connecting Google (and can reopen from Home).
 * It reads stored data only. While the first check is still running it refreshes itself, and it
 * always offers Home, so a slow check never leaves an empty page.
 */
export async function FindingsView() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  // Nothing to report for a business that is not linked to Google (manual entry has no Google check).
  if (!hasConnectedListing(workspace.business.location)) redirect("/dashboard");

  const findings = await loadFindings(
    workspace.business.id,
    googleSearchUrl({ name: workspace.business.name, city: workspace.business.location?.city })
  );

  if (findings.state === "ready") {
    return (
      <div className="mx-auto w-full max-w-xl">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Your Google profile, checked</h1>
        <p className="mt-2 text-sm text-brand-muted">
          Here is what we found, what FoundNearBy will do about it, and what only you can do.
          {findings.scannedAt
            ? ` Checked ${new Date(findings.scannedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}.`
            : ""}
        </p>
        <div className="mt-5">
          <FindingsReport findings={{ ...findings, state: "ready" }} />
        </div>
      </div>
    );
  }

  if (findings.state === "unverified") {
    return (
      <Frame
        title="Google needs to verify this Google profile first"
        intro="Until Google shows it as verified, FoundNearBy cannot read your photos, posts or numbers, so there is no score yet. Posts, replies and profile updates unlock the moment it is verified."
      >
        <a href={GOOGLE_VERIFY_LISTING_URL} target="_blank" rel="noopener noreferrer" className={primaryButtonClass}>
          Verify on Google
        </a>
        {findings.audit ? (
          <Link
            href={`/audit/${findings.audit.id}`}
            className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-ink underline"
          >
            {findings.audit.score !== null ? `See your free audit (score ${findings.audit.score})` : "See your free audit"}
          </Link>
        ) : null}
        <Link href="/dashboard" className="mt-1 flex min-h-11 items-center justify-center text-sm font-semibold text-brand-muted">
          Go to Home
        </Link>
      </Frame>
    );
  }

  if (findings.state === "limited") {
    return (
      <Frame
        title="We could read only part of your Google profile"
        intro="That is not enough for an honest score yet. FoundNearBy keeps checking, and your results appear on Home as soon as more can be read."
      >
        <Link href="/dashboard" className={primaryButtonClass}>
          Go to Home
        </Link>
      </Frame>
    );
  }

  // pending: the first check is on its way. The page refreshes itself and Home is always one tap away.
  return (
    <Frame title="Checking your Google profile…" intro="This takes about a minute. We read your Google profile and run 25 checks. Nothing is changed on Google.">
      <AutoRefresh active />
      <ul className="space-y-2.5">
        {CHECKED.map((item) => (
          <li key={item} className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-sm text-ink">
            <LoaderCircleIcon className="size-5 shrink-0 animate-spin text-brand-muted motion-reduce:animate-none" aria-hidden />
            {item}
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-start gap-2 text-sm text-brand-muted">
        <CheckCircle2Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
        Taking longer than usual? You can carry on. Your results will be on Home when the check finishes.
      </p>
      <Link href="/dashboard" className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-ink underline">
        Go to Home
      </Link>
    </Frame>
  );
}
