import "server-only";

import {
  isAutoApprove,
  loadAutomationPolicy,
} from "@/server/automation/policy";

/**
 * Whether the automation policy lets posts send without a tap. Posts are public
 * and critical, so this is always false today (ADR 0027): autopilot drafts, the
 * owner approves. Kept as the one place autopilot asks, so a future per-type
 * opt-in would only change `isAutoApprove`.
 */
export async function automationPolicyAllowsPosts(
  businessId: string
): Promise<boolean> {
  return isAutoApprove(await loadAutomationPolicy(businessId), "GBP_LOCAL_POST");
}
