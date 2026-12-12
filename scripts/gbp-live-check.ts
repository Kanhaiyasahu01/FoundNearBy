/**
 * READ-ONLY check of the real Google Business Profile integration (roadmap F0).
 *
 *   npm run gbp:live-check                       # first org with a Google grant
 *   npm run gbp:live-check -- --org <orgId>
 *
 * It calls only read methods (list locations, reviews, performance, posts,
 * media) with the stored owner grant and prints counts and pass/fail. It never
 * writes to Google, and never prints review text, tokens or addresses. Write
 * paths (profile edit, reply, post, photo) are verified by hand through the
 * app with an owner-approved test action.
 *
 * Needs DATABASE_URL, GBP_PROVIDER="google" and the GBP_GOOGLE_OAUTH_* env, and
 * an organization that has completed "Connect Google" in the app.
 */
import { prisma } from "@/lib/prisma";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { defaultKeywordRange } from "@/server/gbp-insights/keywords-model";
import type { GbpOwnerContext } from "@/server/channels/gbp/types";

type Row = { check: string; ok: boolean; detail: string };
const rows: Row[] = [];

async function step<T>(
  check: string,
  run: () => Promise<T>,
  detail: (value: T) => string
): Promise<T | null> {
  try {
    const value = await run();
    rows.push({ check, ok: true, detail: detail(value) });
    return value;
  } catch (error) {
    // Error class and HTTP status only: messages can echo owner data.
    const name = error instanceof Error ? error.name : "UnknownError";
    const status =
      typeof error === "object" && error && "status" in error
        ? ` status=${String((error as { status: unknown }).status)}`
        : "";
    rows.push({ check, ok: false, detail: `${name}${status}` });
    return null;
  }
}

function today(offsetDays: number): { year: number; month: number; day: number } {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

async function main(): Promise<void> {
  const provider = getGbpProvider();
  if (!provider) {
    console.error("GBP is off (GBP_PROVIDER or its env is missing).");
    process.exitCode = 1;
    return;
  }
  console.info(`provider=${provider.id} sandbox=${provider.isSandbox}`);
  if (provider.id !== "google") {
    console.error('This check is for real Google: set GBP_PROVIDER="google".');
    process.exitCode = 1;
    return;
  }

  const argIndex = process.argv.indexOf("--org");
  const orgArg = argIndex > -1 ? process.argv[argIndex + 1] : undefined;
  const connection = await prisma.gbpConnection.findFirst({
    where: { provider: "google", ...(orgArg ? { organizationId: orgArg } : {}) },
    orderBy: { updatedAt: "desc" },
    select: { organizationId: true, organization: { select: { name: true } } },
  });
  if (!connection) {
    console.error(
      "No Google grant found. Sign in to the app and use Connect Google first."
    );
    process.exitCode = 1;
    return;
  }
  const owner: GbpOwnerContext = { organizationId: connection.organizationId };
  console.info(`organization: ${connection.organization.name} (${connection.organizationId})`);

  const locations = await step(
    "list locations",
    () => provider.listLocations(owner),
    (l) => `${l.length} location(s)`
  );
  if (!locations || locations.length === 0) return report();

  for (const [index, loc] of locations.slice(0, 3).entries()) {
    const label = `location #${index + 1}`;
    rows.push({
      check: `${label} verification`,
      ok: loc.verification !== "unknown",
      detail: `${loc.verification}, hours=${loc.regularHours ? "yes" : "no"}, placeId=${loc.placeId ? "yes" : "no"}, services=${loc.serviceNames.length}, unreviewed Google updates=${loc.unreviewedGoogleUpdates.join("+") || "none"}`,
    });
    // The precise reason (Voice of Merchant), which is what the red verify card shows.
    const state = await step(
      `${label} verification state`,
      () => provider.getVerificationState(owner, loc.resourceName),
      (s) => `${s.kind}, business authority=${s.hasBusinessAuthority ?? "not given"}`
    );
    // The app pauses every Google feature for an unverified listing; this check does the same.
    if (loc.verification === "unverified" && state?.kind !== "verified") {
      rows.push({
        check: `${label} Google reads`,
        ok: true,
        detail: "skipped on purpose: the listing is not verified, so the app pauses them",
      });
      continue;
    }

    rows.push({
      check: `${label} categories`,
      ok: loc.categories.primary !== null,
      detail: `primary=${loc.categories.primary ? "yes" : "no"}, additional=${loc.categories.additional.length}`,
    });
    if (index === 0) {
      await step(
        `category search`,
        () => provider.searchCategories(owner, "pharm"),
        (c) => `${c.length} result(s)`
      );
    }
    await step(
      `${label} reviews`,
      () => provider.listReviews(owner, loc.resourceName),
      (r) =>
        `${r.length} review(s), ${r.filter((x) => x.replyComment).length} replied`
    );
    await step(
      `${label} performance (30d)`,
      () =>
        provider.getPerformance(owner, loc.resourceName, {
          startDate: today(-31),
          endDate: today(-2),
        }),
      (s) => s.metrics.map((m) => `${m.metric}=${m.total}`).join(" ")
    );
    await step(
      `${label} search keywords (last 3 complete months)`,
      () => provider.getSearchKeywords(owner, loc.resourceName, defaultKeywordRange()),
      // Counts only: never a phrase.
      (k) =>
        `${k.keywords.length} phrase(s), ${k.keywords.filter((x) => x.count !== null).length} with an exact count, ${k.keywords.filter((x) => x.belowThreshold !== null).length} below a threshold`
    );
    await step(
      `${label} booking and ordering links`,
      async () => ({
        offered: await provider.listPlaceActionTypes(owner, loc.resourceName),
        links: await provider.listPlaceActionLinks(owner, loc.resourceName),
      }),
      // The types Google offers this listing (often none) and the link count. Never an address.
      (p) => `offered: ${p.offered.map((o) => o.placeActionType).join(", ") || "none"}; ${p.links.length} link(s)`
    );
    await step(
      `${label} local posts`,
      () => provider.listLocalPosts(owner, loc.resourceName),
      (p) => `${p.length} post(s)`
    );
    await step(
      `${label} media`,
      () => provider.listMedia(owner, loc.resourceName),
      (m) => {
        // Counts only: never a URL, caption or name. This settles what the real list returns.
        const byCategory = new Map<string, number>();
        for (const item of m.items) {
          const key = item.category ?? "(none)";
          byCategory.set(key, (byCategory.get(key) ?? 0) + 1);
        }
        const categories = [...byCategory].map(([k, n]) => `${k}=${n}`).join(" ");
        const attributed = m.items.filter((item) => item.hasAttribution).length;
        return `${m.items.length} read, Google total ${m.total ?? "not given"}, with attribution ${attributed}; categories: ${categories || "none"}`;
      }
    );
  }
  report();
}

function report(): void {
  for (const row of rows) {
    console.info(`${row.ok ? "PASS" : "FAIL"}  ${row.check}: ${row.detail}`);
  }
  if (rows.some((r) => !r.ok)) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    const code =
      typeof error === "object" && error && "code" in error
        ? ` code=${String((error as { code: unknown }).code)}`
        : "";
    console.error(`${error instanceof Error ? error.name : "UnknownError"}${code}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
