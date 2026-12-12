import "server-only";

import { prisma } from "@/lib/prisma";
import { ACTION_STATUS_LABEL } from "@/server/actions/status";
import { readListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import { loadNewLeadSummary } from "@/server/enquiries/store";
import { countOpenOutsideChanges } from "@/server/guard/changes";
import { photoRequestItem, pickPhotoRequest, postPhotoHint, postWantsPhoto } from "@/server/attention/photo-request";
import { loadReviewAskNudge } from "@/server/reputation/ask-nudge";
import { NOT_WEBSITE_TEST_RUN } from "@/server/website/test-runs";
import type { ActionStatus } from "@/generated/prisma/enums";

export type AttentionKind =
  | "awaiting_approval"
  | "low_star_review"
  | "failed"
  | "new_enquiries"
  | "verify_listing"
  | "listing_changed"
  | "ask_reviews"
  | "add_photo";

export type AttentionItem = {
  id: string;
  kind: AttentionKind;
  title: string;
  detail: string;
  href: string;
  /** Lower sorts first (urgent first). */
  priority: number;
  status: ActionStatus;
  statusLabel: string;
  starRating: number | null;
  createdAt: Date;
};

/**
 * Prioritized “Needs you” feed for Home. Action rows, NEW-lead count, and a
 * verify-listing cue when real Google is unverified. Does not invent Google facts.
 */
export async function loadAttentionFeed(
  businessId: string,
  take = 8
): Promise<{
  items: AttentionItem[];
  awaitingCount: number;
  failedCount: number;
  newEnquiryCount: number;
  /** 1 when the connected real-Google listing must be verified before writes. */
  verifyListingCount: number;
  /** Changes made on Google outside FoundNearBy that the owner has not looked at. */
  listingChangeCount: number;
}> {
  const [rows, newLeads, listingGate, listingChanges, askNudge] = await Promise.all([
    prisma.action.findMany({
      where: {
        businessId,
        status: { in: ["AWAITING_APPROVAL", "FAILED"] },
        // Test-tool website runs always end failed until a builder is connected: not the owner's to-do.
        ...NOT_WEBSITE_TEST_RUN,
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: {
        id: true,
        type: true,
        status: true,
        payload: true,
        createdAt: true,
        lastError: true,
        recommendation: { select: { title: true } },
      },
    }),
    loadNewLeadSummary(businessId),
    readListingVerificationGate(businessId),
    countOpenOutsideChanges(businessId),
    loadReviewAskNudge(businessId),
  ]);
  const listingChangeCount = listingChanges.count;
  const newEnquiryCount = newLeads.count;
  const verifyListingCount = listingGate.blocked ? 1 : 0;

  const awaitingCount = rows.filter((r) => r.status === "AWAITING_APPROVAL").length;
  const failedCount = rows.filter((r) => r.status === "FAILED").length;

  const items: AttentionItem[] = [];
  if (verifyListingCount > 0) {
    items.push({
      id: `verify-listing:${businessId}`,
      kind: "verify_listing",
      title: "Verify your Google Business",
      detail: "Needed so posts, replies, and profile updates go live smoothly.",
      href: "/account#google-listing",
      // Ahead of ordinary approvals; after hard failures.
      priority: 12,
      status: "AWAITING_APPROVAL",
      statusLabel: "Setup",
      starRating: null,
      createdAt: new Date(0),
    });
  }
  if (listingChangeCount > 0) {
    items.push({
      id: `listing-changed:${businessId}`,
      kind: "listing_changed",
      title:
        listingChangeCount === 1
          ? "Your Google profile changed"
          : `${listingChangeCount} changes on your Google profile`,
      detail: "Made outside FoundNearBy. Look them over.",
      href: "/tools/changes",
      // After failures and verification, ahead of new enquiries.
      priority: 14,
      status: "AWAITING_APPROVAL",
      statusLabel: "Changed",
      starRating: null,
      createdAt: listingChanges.newestAt ?? new Date(),
    });
  }
  if (newEnquiryCount > 0) {
    items.push({
      id: `enquiries-new:${businessId}`,
      kind: "new_enquiries",
      title:
        newEnquiryCount === 1
          ? "1 new enquiry"
          : `${newEnquiryCount} new enquiries`,
      detail: "Open Enquiries to call or WhatsApp back.",
      href: "/tools/enquiries",
      priority: 15,
      status: "AWAITING_APPROVAL",
      statusLabel: "New",
      starRating: null,
      // Oldest waiting enquiry, so ordering reflects how long it has waited.
      createdAt: newLeads.oldestAt ?? new Date(),
    });
  }
  // The weekly reminder to ask customers for reviews (more recent reviews help the owner show up).
  if (askNudge) {
    items.push({
      id: `ask-reviews:${businessId}`,
      kind: "ask_reviews",
      title: "Ask a customer for a review this week",
      detail: "Recent reviews help you show up and win customers. It takes a minute.",
      href: "/tools/reviews",
      // After failures, verification and enquiries; ahead of ordinary approvals.
      priority: 30,
      status: "AWAITING_APPROVAL",
      statusLabel: "Weekly",
      starRating: null,
      createdAt: new Date(),
    });
  }
  // A waiting post that asked for a photo. (The profile's own photo task is added by the caller that already
  // holds the score, through `withProfilePhotoRequest`; there is never more than one photo request.)
  const waitingPost = rows.find((row) => row.status === "AWAITING_APPROVAL" && postWantsPhoto(row.type, row.payload));
  const postRequest = pickPhotoRequest({
    post: waitingPost ? { actionId: waitingPost.id, hint: postPhotoHint(waitingPost.payload) } : null,
    profileTask: null,
  });
  if (postRequest && waitingPost) {
    items.push(photoRequestItem(businessId, postRequest, waitingPost.createdAt));
  }
  for (const row of rows) {
    const starRating = readStar(row.payload);
    const title = row.recommendation.title;
    const href = `/actions/${row.id}`;

    if (row.status === "FAILED") {
      items.push({
        id: row.id,
        kind: "failed",
        title,
        detail: row.lastError?.slice(0, 120) ?? "Send failed — open to retry.",
        href,
        priority: 10,
        status: row.status,
        statusLabel: ACTION_STATUS_LABEL[row.status],
        starRating,
        createdAt: row.createdAt,
      });
      continue;
    }

    if (
      row.type === "GBP_REVIEW_REPLY" &&
      starRating != null &&
      starRating <= 3
    ) {
      items.push({
        id: row.id,
        kind: "low_star_review",
        title,
        detail: `${starRating}★ reply needs you — autopilot never sends these.`,
        href,
        priority: 20,
        status: row.status,
        statusLabel: ACTION_STATUS_LABEL[row.status],
        starRating,
        createdAt: row.createdAt,
      });
      continue;
    }

    items.push({
      id: row.id,
      kind: "awaiting_approval",
      title,
      detail: "Waiting for your approval before anything is sent.",
      href,
      priority: 40,
      status: row.status,
      statusLabel: ACTION_STATUS_LABEL[row.status],
      starRating,
      createdAt: row.createdAt,
    });
  }

  items.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  return {
    items: items.slice(0, take),
    awaitingCount,
    failedCount,
    newEnquiryCount,
    verifyListingCount,
    listingChangeCount,
  };
}

function readStar(payload: unknown): number | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const value = (payload as { starRating?: unknown }).starRating;
  if (typeof value === "number" && value >= 1 && value <= 5) return value;
  return null;
}
