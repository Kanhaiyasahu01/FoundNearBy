import { APPROVED_REST_DAYS, BACKPRESSURE, DISMISSED_REST_DAYS } from "@/server/improvements/weekly-model";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Days after the wait ends that "the Google work has settled" stops being required, so a stuck
 * profile queue cannot hold the website back for ever.
 */
export const SETTLE_GRACE_DAYS = 4;

/** Everything the rule needs, already read from the database. Pure data in, a decision out. */
export type WebsiteProposalContext = {
  /** Website suggestions switch (Automation). */
  enabled: boolean;
  /** Days to wait after the clock started. */
  delayDays: number;
  /** A site already exists or is being built for this business. */
  siteExists: boolean;
  /** The Google listing shows a website. */
  listingHasWebsite: boolean;
  /** The owner's own profile has a website. */
  ownerHasWebsite: boolean;
  /** When the clock started: the Google connection, else the business's creation. */
  clockStart: Date;
  /** The first profile improvements were prepared, or that automation cannot or will not run. */
  googleWorkSettled: boolean;
  /** Items waiting for the owner (the same count the weekly improvements use for backpressure). */
  waiting: number;
  /** A website proposal is open right now. */
  hasOpenProposal: boolean;
  /** When the owner last said "not now" to a website proposal. */
  lastDismissedAt: Date | null;
  /** When the owner last approved one. */
  lastApprovedAt: Date | null;
};

export type WebsiteProposalReason =
  | "off"
  | "site_exists"
  | "has_website"
  | "already_open"
  | "recently_dismissed"
  | "recently_approved"
  | "too_early"
  | "google_work_pending"
  | "owner_busy";

export type WebsiteProposalDecision = { propose: true } | { propose: false; reason: WebsiteProposalReason };

/**
 * Should the agent suggest "Build your website" now? Table-driven in the tests. It proposes only when ALL hold:
 * the switch is on, no site exists, neither the listing nor the owner has a website, nothing is already open,
 * the owner did not refuse one in the last 30 days or approve one in the last 90, the wait is over, the Google
 * work has settled (or the grace after the wait ran out), and fewer than 10 items wait for the owner.
 * Not part of it: a verified listing. The website is not a Google feature (ADR 0032).
 */
export function decideWebsiteProposal(context: WebsiteProposalContext, now: Date): WebsiteProposalDecision {
  if (!context.enabled) return { propose: false, reason: "off" };
  if (context.siteExists) return { propose: false, reason: "site_exists" };
  if (context.listingHasWebsite || context.ownerHasWebsite) return { propose: false, reason: "has_website" };
  if (context.hasOpenProposal) return { propose: false, reason: "already_open" };
  if (context.lastDismissedAt && now.getTime() - context.lastDismissedAt.getTime() < DISMISSED_REST_DAYS * DAY_MS) {
    return { propose: false, reason: "recently_dismissed" };
  }
  if (context.lastApprovedAt && now.getTime() - context.lastApprovedAt.getTime() < APPROVED_REST_DAYS * DAY_MS) {
    return { propose: false, reason: "recently_approved" };
  }

  const dueAt = context.clockStart.getTime() + context.delayDays * DAY_MS;
  if (now.getTime() < dueAt) return { propose: false, reason: "too_early" };
  const graceEndsAt = dueAt + SETTLE_GRACE_DAYS * DAY_MS;
  if (!context.googleWorkSettled && now.getTime() < graceEndsAt) return { propose: false, reason: "google_work_pending" };
  // A crowded list always waits: one more item would bury the owner (the same rule the weekly improvements follow).
  if (context.waiting >= BACKPRESSURE) return { propose: false, reason: "owner_busy" };
  return { propose: true };
}
