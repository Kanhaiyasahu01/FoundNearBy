import "server-only";

import { z } from "zod";
import type { ActionType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

/** How FoundNearBy treats a newly proposed action of this type. */
export const AutomationMode = {
  REQUIRE_APPROVAL: "REQUIRE_APPROVAL",
  AUTO_APPROVE: "AUTO_APPROVE",
} as const;

export type AutomationMode =
  (typeof AutomationMode)[keyof typeof AutomationMode];

/** Action types that may be governed by automation policy today. */
export const AUTOMATION_ACTION_TYPES = [
  "GBP_PROFILE_UPDATE",
  "GBP_REVIEW_REPLY",
  "GBP_LOCAL_POST",
] as const satisfies readonly ActionType[];

export type AutomationActionType = (typeof AUTOMATION_ACTION_TYPES)[number];

export type AutomationPolicy = Record<AutomationActionType, AutomationMode>;

/**
 * Critical changes: what customers see and how they reach the business (profile
 * fields including categories and services, and public posts). They ALWAYS wait
 * for the owner, whatever is stored in the automation settings (ADR 0027).
 * Photos (`GBP_MEDIA_CREATE`) are not in the policy at all, so they cannot be
 * auto-approved either, and deleting a reply or photo is never automated.
 */
export const CRITICAL_ACTION_TYPES = [
  "GBP_PROFILE_UPDATE",
  "GBP_LOCAL_POST",
] as const satisfies readonly AutomationActionType[];

/**
 * The only types the owner may let run without a tap: star-gated review replies
 * (1-3 star replies still wait, see `review-auto-approve`).
 */
export const AUTOMATABLE_ACTION_TYPES = [
  "GBP_REVIEW_REPLY",
] as const satisfies readonly AutomationActionType[];

/** True when this action type always needs the owner's approval. */
export function isCriticalActionType(type: ActionType): boolean {
  return !(AUTOMATABLE_ACTION_TYPES as readonly ActionType[]).includes(type);
}

const modeSchema = z.enum([
  AutomationMode.REQUIRE_APPROVAL,
  AutomationMode.AUTO_APPROVE,
]);

const policySchema = z.object({
  GBP_PROFILE_UPDATE: modeSchema.default(AutomationMode.REQUIRE_APPROVAL),
  GBP_REVIEW_REPLY: modeSchema.default(AutomationMode.REQUIRE_APPROVAL),
  GBP_LOCAL_POST: modeSchema.default(AutomationMode.REQUIRE_APPROVAL),
});

/** Safe default: every type needs the owner (a leading competitor "require approval"). */
export const DEFAULT_AUTOMATION_POLICY: AutomationPolicy = {
  GBP_PROFILE_UPDATE: AutomationMode.REQUIRE_APPROVAL,
  GBP_REVIEW_REPLY: AutomationMode.REQUIRE_APPROVAL,
  GBP_LOCAL_POST: AutomationMode.REQUIRE_APPROVAL,
};

/**
 * Parse stored JSON into a complete policy. Unknown/partial shapes fall back
 * per key to REQUIRE_APPROVAL — never silently enable AUTO_APPROVE. Critical
 * types are forced to REQUIRE_APPROVAL even if an older setting stored
 * AUTO_APPROVE for them (ADR 0027), so every reader sees the effective rule.
 */
export function parseAutomationPolicy(raw: unknown): AutomationPolicy {
  if (raw == null || typeof raw !== "object") {
    return { ...DEFAULT_AUTOMATION_POLICY };
  }
  const parsed = policySchema.safeParse(raw);
  if (!parsed.success) return { ...DEFAULT_AUTOMATION_POLICY };
  return {
    // Critical: the stored value is ignored.
    GBP_PROFILE_UPDATE: AutomationMode.REQUIRE_APPROVAL,
    GBP_LOCAL_POST: AutomationMode.REQUIRE_APPROVAL,
    GBP_REVIEW_REPLY: parsed.data.GBP_REVIEW_REPLY,
  };
}

/**
 * Load policy for one business. One cheap indexed lookup; missing business
 * yields defaults (fail closed to require approval).
 */
export async function loadAutomationPolicy(
  businessId: string
): Promise<AutomationPolicy> {
  const row = await prisma.business.findUnique({
    where: { id: businessId },
    select: { automationPolicy: true },
  });
  return parseAutomationPolicy(row?.automationPolicy);
}

/**
 * True when this action type should skip the owner's inbox. Only the
 * automatable types can; a critical type never does, even if a hand-built
 * policy object says otherwise.
 */
export function isAutoApprove(
  policy: AutomationPolicy,
  type: ActionType
): boolean {
  if (type !== "GBP_REVIEW_REPLY") return false;
  return policy[type] === AutomationMode.AUTO_APPROVE;
}
