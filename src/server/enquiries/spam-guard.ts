import type { FormTokenCheck } from "@/server/enquiries/form-token";

/** Default max form creates per business per rolling hour. */
export const ENQUIRY_HOURLY_CAP = 30;

export type SpamDecision =
  | { allow: true }
  | { allow: false; reason: "honeypot" | "token" | "hourly_cap" };

/**
 * Pure spam gate for the public form. Callers map every deny to the same
 * neutral success page so bots learn nothing about which check failed.
 */
export function decideEnquirySpam(input: {
  honeypot: string | null | undefined;
  tokenCheck: FormTokenCheck;
  createsInLastHour: number;
  hourlyCap?: number;
}): SpamDecision {
  if (input.honeypot && input.honeypot.trim().length > 0) {
    return { allow: false, reason: "honeypot" };
  }
  if (!input.tokenCheck.ok) {
    return { allow: false, reason: "token" };
  }
  const cap = input.hourlyCap ?? ENQUIRY_HOURLY_CAP;
  if (input.createsInLastHour >= cap) {
    return { allow: false, reason: "hourly_cap" };
  }
  return { allow: true };
}
