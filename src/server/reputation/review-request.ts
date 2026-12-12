import "server-only";

import { randomBytes } from "node:crypto";
import { Channel, ChannelStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  googleWriteReviewUrl,
  reviewRequestPublicUrl,
  reviewShareUrl,
} from "@/server/reputation/url-helpers";

export {
  googleWriteReviewUrl,
  reviewRequestAppOrigin,
  reviewRequestPublicUrl,
} from "@/server/reputation/url-helpers";

function newToken(): string {
  // 10 bytes → 16 url-safe chars; not a business id.
  return randomBytes(10).toString("base64url");
}

export type ReviewRequestLinkView = {
  token: string;
  publicUrl: string;
  clickCount: number;
  lastClickedAt: Date | null;
  /** How many times the owner sent the ready message (WhatsApp or SMS). */
  sentCount: number;
  lastSentAt: Date | null;
  /** Null when ChannelProfile has no placeId — link cannot redirect yet. */
  googleReviewUrl: string | null;
  /**
   * The link to give customers (shown, copied, in the QR and the ready message). FoundNearBy's short
   * link on a public https address, otherwise Google's review page itself, so it never points at
   * localhost. Null when there is no Google review page yet.
   */
  shareUrl: string | null;
};

/**
 * Load the connected GBP placeId for one business (primary location).
 * One query; null when not connected or placeId never stored.
 */
export async function loadConnectedPlaceId(
  businessId: string
): Promise<string | null> {
  const row = await prisma.channelProfile.findFirst({
    where: {
      channel: Channel.GOOGLE_BUSINESS_PROFILE,
      status: ChannelStatus.CONNECTED,
      location: { businessId, isPrimary: true },
    },
    select: { placeId: true },
  });
  const placeId = row?.placeId?.trim();
  return placeId ? placeId : null;
}

/**
 * Ensure one review-request link exists for the business. Creates on first
 * open; never rotates the token (share stickiness).
 */
export async function getOrCreateReviewRequestLink(
  businessId: string
): Promise<ReviewRequestLinkView> {
  const select = { token: true, clickCount: true, lastClickedAt: true, sentCount: true, lastSentAt: true } as const;
  const existing = await prisma.reviewRequestLink.findUnique({ where: { businessId }, select });

  const link = existing ?? (await prisma.reviewRequestLink.create({ data: { businessId, token: newToken() }, select }));

  const placeId = await loadConnectedPlaceId(businessId);
  const publicUrl = reviewRequestPublicUrl(link.token);
  const googleReviewUrl = placeId ? googleWriteReviewUrl(placeId) : null;
  return {
    token: link.token,
    publicUrl,
    clickCount: link.clickCount,
    lastClickedAt: link.lastClickedAt,
    sentCount: link.sentCount,
    lastSentAt: link.lastSentAt,
    googleReviewUrl,
    shareUrl: reviewShareUrl({ shortUrl: publicUrl, googleReviewUrl }),
  };
}

export type ReviewRequestClickResult =
  | { ok: true; redirectUrl: string }
  | { ok: false; reason: "not_found" | "no_place_id" };

/**
 * Record a guest click and resolve the Google write-a-review URL. Token is the
 * only authority (no session). Unknown token → not_found; missing placeId →
 * no_place_id (honest — do not invent a Maps search URL).
 */
export async function recordReviewRequestClick(
  token: string
): Promise<ReviewRequestClickResult> {
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 64) {
    return { ok: false, reason: "not_found" };
  }

  const link = await prisma.reviewRequestLink.findUnique({
    where: { token: trimmed },
    select: { id: true, businessId: true },
  });
  if (!link) return { ok: false, reason: "not_found" };

  const placeId = await loadConnectedPlaceId(link.businessId);
  if (!placeId) return { ok: false, reason: "no_place_id" };

  await prisma.reviewRequestLink.update({
    where: { id: link.id },
    data: {
      clickCount: { increment: 1 },
      lastClickedAt: new Date(),
    },
  });

  return { ok: true, redirectUrl: googleWriteReviewUrl(placeId) };
}
