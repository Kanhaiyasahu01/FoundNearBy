/**
 * MANUAL write check of the real Google Business Profile integration (roadmap F0).
 *
 *   npx tsx --env-file=<.env> --tsconfig tsconfig.worker.json scripts/gbp-live-write-check.ts profile-noop
 *
 * This is NOT product code: it calls the provider directly, outside the approved-
 * action runner, because the product owner asked for a one-off check on their own
 * listing (2026-11-19). Never import it from the app.
 *
 * `profile-noop` re-sends the listing's CURRENT description, website and phone
 * unchanged through `updateLocation`, then reads the listing back and fails if
 * anything differs. It proves the PATCH wire path (update mask, auth, schema) on
 * real Google without changing what customers see. Prints field presence and
 * PASS/FAIL only, never the values.
 */
import { prisma } from "@/lib/prisma";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { GbpLocationPatch } from "@/server/channels/gbp/types";

async function main(): Promise<void> {
  const mode = process.argv[2];
  if (mode !== "profile-noop" && mode !== "categories-noop") {
    console.error("Usage: gbp-live-write-check.ts profile-noop|categories-noop");
    process.exitCode = 1;
    return;
  }
  const provider = getGbpProvider();
  if (!provider || provider.id !== "google") {
    console.error('Needs GBP_PROVIDER="google".');
    process.exitCode = 1;
    return;
  }
  // Several organizations can each hold a Google grant: always say which one is used.
  const orgIndex = process.argv.indexOf("--org");
  const orgArg = orgIndex > -1 ? process.argv[orgIndex + 1] : undefined;
  const connection = await prisma.gbpConnection.findFirst({
    where: { provider: "google", ...(orgArg ? { organizationId: orgArg } : {}) },
    orderBy: { updatedAt: "desc" },
    select: { organizationId: true, organization: { select: { name: true } } },
  });
  if (!connection) {
    console.error("No Google grant found.");
    process.exitCode = 1;
    return;
  }
  const owner = { organizationId: connection.organizationId };
  console.info(`organization: ${connection.organization.name} (${connection.organizationId})`);

  const [before] = await provider.listLocations(owner);
  if (!before) {
    console.error("No location.");
    process.exitCode = 1;
    return;
  }
  if (mode === "categories-noop") {
    // The WHOLE block, unchanged: primary plus current additional ones, through the real provider path.
    const set = before.categories;
    if (!set.primary) {
      console.error("No primary category to re-send.");
      process.exitCode = 1;
      return;
    }
    await provider.updateLocation(owner, before.resourceName, {
      categories: {
        primaryId: set.primary.id,
        additionalIds: set.additional.map((c) => c.id),
      },
    });
    console.info("PASS  categories write accepted by Google (whole block, unchanged)");
    const after = (await provider.listLocations(owner)).find(
      (l) => l.resourceName === before.resourceName
    );
    const same = JSON.stringify(after?.categories) === JSON.stringify(before.categories);
    console.info(`${same ? "PASS" : "FAIL"}  read-back categories identical (nothing changed)`);
    if (!same) process.exitCode = 1;
    return;
  }

  // Optional 3rd arg narrows the fields, e.g. `description,websiteUri`.
  const only = process.argv[3]?.split(",");
  const wants = (field: string) => !only || only.includes(field);
  const patch: GbpLocationPatch = {};
  if (before.description && wants("description")) patch.description = before.description;
  if (before.websiteUri && wants("websiteUri")) patch.websiteUri = before.websiteUri;
  if (before.primaryPhone && wants("primaryPhone")) patch.primaryPhone = before.primaryPhone;
  if (before.regularHours && wants("regularHours")) patch.regularHours = before.regularHours;
  console.info(`fields sent unchanged: ${Object.keys(patch).join(", ") || "none"}`);
  if (Object.keys(patch).length === 0) {
    console.error("Nothing to re-send.");
    process.exitCode = 1;
    return;
  }

  await provider.updateLocation(owner, before.resourceName, patch);
  console.info("PASS  updateLocation accepted by Google");

  const after = (await provider.listLocations(owner)).find(
    (l) => l.resourceName === before.resourceName
  );
  const same =
    after !== undefined &&
    after.description === before.description &&
    after.websiteUri === before.websiteUri &&
    after.primaryPhone === before.primaryPhone &&
    JSON.stringify(after.regularHours) === JSON.stringify(before.regularHours) &&
    after.title === before.title;
  console.info(`${same ? "PASS" : "FAIL"}  read-back matches (nothing changed)`);
  if (!same) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    const status =
      typeof error === "object" && error && "status" in error
        ? ` status=${String((error as { status: unknown }).status)}`
        : "";
    // Google's own validation message, with every digit masked so it cannot echo a phone number.
    const reason =
      error instanceof Error && status ? ` "${error.message.replace(/\d/g, "#")}"` : "";
    console.error(`${error instanceof Error ? error.name : "UnknownError"}${status}${reason}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
