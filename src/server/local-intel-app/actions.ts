"use server";

import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { isDemoOrganization } from "@/server/demo/config";
import { runDueJobs, kickJobs } from "@/server/jobs/kick";
import { getSubject, requestGridScan, setScanDay, upsertSubject } from "@/server/local-intel";
import { ensureSubjectFromGoogle } from "@/server/local-intel-app/auto-setup";
import { enqueueScanStep } from "@/server/local-intel-app/jobs";
import { ownerMessage } from "@/server/local-intel-app/refusals";
import { LOCAL_INTEL_APP_REF, getLocalIntelRuntime } from "@/server/local-intel-app/runtime";
import { parseReportDay, parseSetupForm } from "@/server/local-intel-app/setup-model";

const BASE = "/tools/maps";

/** Where to go back to, with one short message the screen shows. */
function back(kind: "error" | "saved" | "started" | "reused" | "dayset", message?: string, keyword?: string): never {
  const query = new URLSearchParams();
  if (keyword) query.set("keyword", keyword);
  query.set(kind, message ?? "1");
  redirect(`${BASE}?${query.toString()}`);
}

/** The signed-in owner's business. The business comes from the session, never from the form. */
async function currentBusinessId(): Promise<string> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  if (isDemoOrganization(workspace.organizationId)) back("error", "The demo uses sample rankings, so new scans are off.");
  return workspace.business.id;
}

/**
 * The owner saves where to search from, the language, the keywords and the grid. Country and language are chosen on the
 * form and never guessed. Everything is checked against the limits that apply before anything is stored.
 */
export async function saveMapsSetupAction(formData: FormData): Promise<void> {
  const businessId = await currentBusinessId();
  const runtime = getLocalIntelRuntime();
  if (runtime === null) back("error", "Map ranking is not set up for this app yet.");
  if (!runtime.manualControls) back("error", "Your AI agent sets this up by itself.");

  const parsed = parseSetupForm(formData, runtime.limits);
  if (!parsed.ok) back("error", parsed.error);

  await upsertSubject(prisma, { appRef: LOCAL_INTEL_APP_REF, subjectRef: businessId, ...parsed.value });
  back("saved");
}

/**
 * The owner picks the day of the month their Maps ranking is checked (1 to 28), as a leading competitor lets them. It applies from the next
 * check; a scan already made this month is not repeated. The business comes from the session, never from the form.
 */
export async function saveReportDayAction(formData: FormData): Promise<void> {
  const businessId = await currentBusinessId();
  if (getLocalIntelRuntime() === null) back("error", "Map ranking is not set up for this app yet.");
  const parsed = parseReportDay(formData.get("day"));
  if (!parsed.ok) back("error", parsed.error);
  const saved = await setScanDay(prisma, LOCAL_INTEL_APP_REF, businessId, parsed.day);
  if (!saved) back("error", "Your Maps ranking is not set up yet.");
  back("dayset");
}

/**
 * The owner starts a scan for one keyword. The page never calls the provider: this opens the run (checking the limits and
 * reserving the money under the caps) and queues a job, which does the buying. An identical recent real scan is shown
 * again instead of being bought twice.
 */
export async function startMapsScanAction(formData: FormData): Promise<void> {
  const businessId = await currentBusinessId();
  const runtime = getLocalIntelRuntime();
  if (runtime === null) back("error", "Map ranking is not set up for this app yet.");
  if (!runtime.manualControls) back("error", "Your AI agent starts your scans by itself.");
  const keyword = String(formData.get("keyword") ?? "").trim();

  // While real scans are being tested, each one needs an explicit tick. Checked here, not only in the form. In production
  // there is no tick: the owner just taps Scan.
  if (runtime.testProfile && formData.get("confirmSpend") !== "yes") {
    back("error", "Tick the box to confirm this scan spends real credit.", keyword);
  }

  const subject = await getSubject(prisma, LOCAL_INTEL_APP_REF, businessId);
  if (subject === null) back("error", "Save your map setup first.", keyword);

  const result = await requestGridScan(
    {
      db: prisma,
      provider: runtime.provider,
      caps: runtime.caps,
      liveGuard: runtime.liveGuard,
      limits: runtime.limits,
      clock: () => new Date(),
      newId: randomUUID,
    },
    { appRef: LOCAL_INTEL_APP_REF, subject, keyword },
  );
  if (!result.ok) back("error", ownerMessage(result.reason, result.message, runtime.testProfile), keyword);
  if (result.reused) back("reused", undefined, keyword);

  await enqueueScanStep(LOCAL_INTEL_APP_REF, result.runId, 0);
  kickJobs();
  back("started", undefined, keyword);
}

/**
 * Testing version only: sets the business up from its connected Google listing (map location, place ID, language, country and
 * keywords), exactly as the AI agent does by itself in production. Replaces an earlier setup. It never spends money.
 */
export async function autoSetupAction(): Promise<void> {
  const businessId = await currentBusinessId();
  const runtime = getLocalIntelRuntime();
  if (runtime === null) back("error", "Map ranking is not set up for this app yet.");
  if (!runtime.manualControls) back("error", "Your AI agent sets this up by itself.");
  const result = await ensureSubjectFromGoogle(businessId, { force: true });
  if (!result.ok) back("error", result.message);
  back("saved");
}

/** Runs any due scan steps now and returns, so the page can show new results without waiting for a timer. */
export async function pokeMapsScanAction(): Promise<void> {
  await currentBusinessId();
  await runDueJobs(3);
}
