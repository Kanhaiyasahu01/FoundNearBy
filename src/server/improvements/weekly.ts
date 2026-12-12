import "server-only";

import type { ActionStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { logExpectedFailure } from "@/lib/safe-log";
import { proposeAttributeChange } from "@/server/actions/attribute-proposal";
import { loadOpenServicesActionId } from "@/server/actions/open-proposals";
import { prepareServicesProposal } from "@/server/actions/service-proposal";
import { suggestAttributesForBusiness } from "@/server/actions/attribute-suggestions";
import { loadGbpTarget } from "@/server/actions/gbp-target";
import { saveSuggestions } from "@/server/actions/store";
import { loadBusinessSnapshot } from "@/server/business/access";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { draftProfileDescription } from "@/server/gbp-agent/draft-description";
import {
  APPROVED_REST_DAYS,
  decideImprovements,
  DISMISSED_REST_DAYS,
  OPEN_STATUSES,
  suggestionsToChanges,
  type ImprovementContext,
} from "@/server/improvements/weekly-model";
import { runWindowStart } from "@/server/improvements/settings-model";
import { loadProfileImprovements } from "@/server/improvements/settings-store";
import { isLlmConfigured } from "@/server/llm/config";
import { descriptionProblems, type StoredScan } from "@/server/optimization/rules";
import { weekStartOf } from "@/server/optimization/weekly-plan";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";

const WEEKLY_KIND = "weekly.improvements";
const DAY_MS = 86_400_000;

/** The id of a description proposal that is still waiting or on its way to Google, or null. */
export async function loadOpenDescriptionActionId(businessId: string): Promise<string | null> {
  const open = await prisma.action.findFirst({
    where: {
      businessId,
      type: "GBP_PROFILE_UPDATE",
      status: { in: [...OPEN_STATUSES] },
      payload: { path: ["field"], equals: "description" },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return open?.id ?? null;
}

/** Whether a proposal for this field (status and age) exists, for the "do not repeat" rule. */
async function fieldActionSince(
  businessId: string,
  field: "description" | "attributes" | "services",
  statuses: readonly ActionStatus[],
  days: number,
  now: Date
): Promise<boolean> {
  const found = await prisma.action.findFirst({
    where: {
      businessId,
      type: "GBP_PROFILE_UPDATE",
      status: { in: [...statuses] },
      payload: { path: ["field"], equals: field },
      updatedAt: { gte: new Date(now.getTime() - days * DAY_MS) },
    },
    select: { id: true },
  });
  return found !== null;
}

/** The kinds (description, attributes, services) that have EVER had a proposal for this business, in any status. */
async function loadPreparedFields(businessId: string): Promise<ReadonlySet<string>> {
  // One existence check per kind, with no row cap: a long history of one kind must never hide another.
  const kinds = ["description", "attributes", "services"] as const;
  const found = await Promise.all(
    kinds.map((field) =>
      prisma.action.findFirst({
        where: { businessId, type: "GBP_PROFILE_UPDATE", payload: { path: ["field"], equals: field } },
        select: { id: true },
      })
    )
  );
  return new Set(kinds.filter((_, index) => found[index] !== null));
}

/** Whether an attributes proposal is already waiting. */
async function hasOpenAttributes(businessId: string): Promise<boolean> {
  const found = await prisma.action.findFirst({
    where: {
      businessId,
      type: "GBP_PROFILE_UPDATE",
      status: { in: [...OPEN_STATUSES] },
      payload: { path: ["field"], equals: "attributes" },
    },
    select: { id: true },
  });
  return found !== null;
}

/**
 * FoundNearBy's profile improvements (Phase 1): prepare, for the owner's approval, what the score
 * says is weak: a description rewrite and, when few attributes are set, an attributes proposal.
 * Nothing is sent: every result is an awaiting-approval action that shows up in "Ready for your
 * OK" (ADR 0027). It runs only when the owner turned on "Profile improvements" (its own card on
 * Automation), the listing is verified, the AI is configured, and at most once per cadence
 * (weekly, every 2 weeks, monthly) per business; it never repeats an idea the owner dismissed
 * or just approved, and prepares nothing new while 10 or more items already wait. Called at the
 * end of `gbp.detect`, after the scan; every failure is logged and swallowed so it can never fail
 * the check that ran it.
 */
export async function prepareWeeklyImprovements(businessId: string, scan: StoredScan | null, now = new Date()): Promise<number> {
  try {
    // Its own switch (the "Profile improvements" card), not Auto posts. The week itself is defined
    // by the same function and time zone as the weekly plan on Home.
    const [settings, { config: postConfig }] = await Promise.all([loadProfileImprovements(businessId), loadPostAutopilot(businessId)]);
    if (!settings.enabled || !isLlmConfigured() || !scan) return 0;
    if (!(await googleAccess(businessId)).allowed) return 0;

    const { start } = weekStartOf(now, postConfig.timeZone);
    const alreadyThisPeriod = await prisma.agentRun.count({
      where: { businessId, kind: WEEKLY_KIND, status: "SUCCEEDED", startedAt: { gte: runWindowStart(start, settings.cadence) } },
    });

    const [
      waiting,
      openDescription,
      openAttributes,
      descDismissed,
      descApproved,
      attrDismissed,
      attrApproved,
      openServices,
      servDismissed,
      servApproved,
      everPrepared,
    ] = await Promise.all([
      prisma.action.count({ where: { businessId, status: "AWAITING_APPROVAL" } }),
      loadOpenDescriptionActionId(businessId),
      hasOpenAttributes(businessId),
      fieldActionSince(businessId, "description", ["DISMISSED"], DISMISSED_REST_DAYS, now),
      fieldActionSince(businessId, "description", ["SUBMITTED", "VERIFIED"], APPROVED_REST_DAYS, now),
      fieldActionSince(businessId, "attributes", ["DISMISSED"], DISMISSED_REST_DAYS, now),
      fieldActionSince(businessId, "attributes", ["SUBMITTED", "VERIFIED"], APPROVED_REST_DAYS, now),
      loadOpenServicesActionId(businessId),
      fieldActionSince(businessId, "services", ["DISMISSED"], DISMISSED_REST_DAYS, now),
      fieldActionSince(businessId, "services", ["SUBMITTED", "VERIFIED"], APPROVED_REST_DAYS, now),
      loadPreparedFields(businessId),
    ]);

    const failing = new Set(scan.results.filter((r) => r.status === "fail").map((r) => r.id));
    const decided = decideImprovements({
      alreadyThisPeriod: alreadyThisPeriod > 0,
      waiting,
      failing,
      openDescription: openDescription !== null,
      openAttributes,
      descriptionBlocked: descDismissed || descApproved,
      attributesBlocked: attrDismissed || attrApproved,
      openServices: openServices !== null,
      servicesBlocked: servDismissed || servApproved,
      neverPrepared: {
        description: !everPrepared.has("description"),
        attributes: !everPrepared.has("attributes"),
        services: !everPrepared.has("services"),
      },
    } satisfies ImprovementContext);
    // The owner chooses which kinds to prepare.
    const plan = {
      description: decided.description && settings.description,
      attributes: decided.attributes && settings.attributes,
      services: decided.services && settings.services,
    };
    if (!plan.description && !plan.attributes && !plan.services) return 0;

    const run = await prisma.agentRun.create({ data: { businessId, kind: WEEKLY_KIND, status: "RUNNING" }, select: { id: true } });
    let prepared = 0;
    let failed = false;

    if (plan.description) {
      const made = await prepareDescription(businessId);
      if (made === "made") prepared += 1;
      if (made === "failed") failed = true;
    }
    if (plan.attributes) {
      const made = await prepareAttributes(businessId);
      if (made === "made") prepared += 1;
      if (made === "failed") failed = true;
    }
    if (plan.services) {
      // Google's list for the category, for the owner to tick (the AI only points at what their own words say).
      const made = await prepareServices(businessId);
      if (made === "made") prepared += 1;
    }

    await prisma.agentRun.update({
      where: { id: run.id },
      data: {
        // A model failure leaves the week open, so the next check tries again.
        status: failed && prepared === 0 ? "FAILED" : "SUCCEEDED",
        completedAt: new Date(),
        summary: `prepared ${prepared} ${prepared === 1 ? "improvement" : "improvements"}`,
      },
    });
    return prepared;
  } catch (error) {
    logExpectedFailure("weekly improvements failed", error);
    return 0;
  }
}

/** Draft and save one description rewrite. "skipped" when the draft is not usable (never sent anywhere). */
export async function prepareDescription(businessId: string): Promise<"made" | "skipped" | "failed"> {
  const [business, target] = await Promise.all([loadBusinessSnapshot(businessId), loadGbpTarget(businessId)]);
  if (!business || !target) return "skipped";
  const draft = await draftProfileDescription(business);
  if (!draft) return "failed";
  // A draft that breaks Google's rules, or is not a real improvement, is thrown away, not saved.
  if (descriptionProblems(draft).length > 0) return "skipped";
  if (draft.trim() === (business.description ?? "").trim()) return "skipped";

  await saveSuggestions({
    businessId,
    externalRef: target.externalRef,
    // Nothing is compared here, so detection's "now matches" clean-up cannot close this proposal.
    checkedFields: [],
    suggestions: [
      {
        field: "description",
        value: draft,
        current: business.description ?? null,
        title: "Improve your description on Google",
        detail: "FoundNearBy rewrote your description to be clearer and more complete, keeping what is true. Read it and approve, edit or dismiss.",
        severity: "MEDIUM",
      },
    ],
  });
  return "made";
}

/** Offer the services Google lists for the category as one proposal for the owner to tick. "skipped" when nothing is left to offer. */
async function prepareServices(businessId: string): Promise<"made" | "skipped"> {
  const result = await prepareServicesProposal(businessId);
  return result.ok && !result.reused ? "made" : "skipped";
}

/** Ask the AI which attributes the owner's own text supports, and save them as one proposal. */
async function prepareAttributes(businessId: string): Promise<"made" | "skipped" | "failed"> {
  const result = await suggestAttributesForBusiness(businessId);
  // "Nothing matches" and "everything is set" are normal outcomes, not failures.
  if (!result.ok) return "skipped";
  const saved = await proposeAttributeChange(businessId, suggestionsToChanges(result.suggestions));
  return saved.ok ? "made" : "skipped";
}
