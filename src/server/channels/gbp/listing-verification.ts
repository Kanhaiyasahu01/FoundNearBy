import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { GbpListingVerification } from "@/generated/prisma/enums";
import {
  isTestBackendExternalId,
  parseGbpExternalId,
} from "@/server/channels/gbp/connection";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { GbpVerification } from "@/server/channels/gbp/types";

/** Owner-facing Google Business Manager locations hub. */
export const GOOGLE_VERIFY_LISTING_URL =
  "https://business.google.com/locations";

/** Safe message for redirects / FAILED actions when writes are blocked. */
export const LISTING_UNVERIFIED_OWNER_MESSAGE =
  "Verify your Google Business Profile so this change can go live smoothly.";

/** Map provider domain verification onto the persisted enum. */
export function toListingVerification(
  value: GbpVerification
): GbpListingVerification {
  if (value === "verified") return GbpListingVerification.VERIFIED;
  if (value === "unverified") return GbpListingVerification.UNVERIFIED;
  return GbpListingVerification.UNKNOWN;
}

export type ListingVerificationGate = {
  /** True when real-Google writes should be refused until the owner verifies. */
  blocked: boolean;
  verification: GbpListingVerification;
  /** Connected listing external id, when present. */
  externalId: string | null;
  /** Calm owner copy when blocked; null when not. */
  message: string | null;
};

/**
 * Should channel writes wait on Google listing verification?
 * Test backends never block (sandbox/local are not real Google evidence).
 * UNKNOWN soft-allows (we have not read status yet); UNVERIFIED hard-blocks.
 */
export function isListingWriteBlocked(
  verification: GbpListingVerification,
  externalId: string | null | undefined
): boolean {
  if (isTestBackendExternalId(externalId)) return false;
  return verification === GbpListingVerification.UNVERIFIED;
}

/**
 * Load verification for the workspace's connected GBP listing (one query).
 * Safe in workers and server actions (no React request cache).
 */
export async function readListingVerificationGate(
  businessId: string
): Promise<ListingVerificationGate> {
  const row = await prisma.channelProfile.findFirst({
    where: {
      channel: "GOOGLE_BUSINESS_PROFILE",
      status: "CONNECTED",
      location: { businessId, isPrimary: true },
    },
    select: {
      externalId: true,
      listingVerification: true,
    },
  });

  if (!row?.externalId) {
    return {
      blocked: false,
      verification: GbpListingVerification.UNKNOWN,
      externalId: null,
      message: null,
    };
  }

  const verification = row.listingVerification;
  const blocked = isListingWriteBlocked(verification, row.externalId);
  return {
    blocked,
    verification,
    externalId: row.externalId,
    message: blocked
      ? "Google still needs this profile verified. Finish that once so posts, replies, photos, and profile updates can go live smoothly."
      : null,
  };
}

/**
 * Per-request cached gate for RSC trees (Home, Account, action pages).
 * Workers must call `readListingVerificationGate` instead.
 */
export const loadListingVerificationGate = cache(readListingVerificationGate);

/**
 * Fail-closed check for apply jobs: returns an owner-safe error message when
 * the connected listing is unverified on real Google, else null.
 */
export async function listingWriteBlockReason(
  externalId: string | null | undefined
): Promise<string | null> {
  if (!externalId) return null;
  const row = await prisma.channelProfile.findFirst({
    where: { channel: "GOOGLE_BUSINESS_PROFILE", externalId },
    select: { listingVerification: true, externalId: true },
  });
  if (!row) return null;
  return isListingWriteBlocked(row.listingVerification, row.externalId)
    ? LISTING_UNVERIFIED_OWNER_MESSAGE
    : null;
}

/**
 * Persist verification (+ optional placeId) for a connected listing external id.
 * No-op when the row is missing. Used after import and after a fresh Google read.
 */
export async function persistListingVerification(input: {
  externalId: string;
  verification: GbpVerification;
  placeId?: string | null;
}): Promise<void> {
  await prisma.channelProfile.updateMany({
    where: {
      channel: "GOOGLE_BUSINESS_PROFILE",
      externalId: input.externalId,
    },
    data: {
      listingVerification: toListingVerification(input.verification),
      ...(input.placeId !== undefined ? { placeId: input.placeId } : {}),
      lastCheckedAt: new Date(),
    },
  });
}

/**
 * Re-read the connected listing from the active provider and update
 * `listingVerification`. Returns the new gate snapshot for the UI.
 */
export async function refreshListingVerification(input: {
  businessId: string;
  organizationId: string;
}): Promise<ListingVerificationGate> {
  const gate = await readListingVerificationGate(input.businessId);
  if (!gate.externalId) return gate;

  const provider = getGbpProvider();
  const parsed = parseGbpExternalId(gate.externalId);
  if (!provider || !parsed || parsed.provider !== provider.id) {
    return gate;
  }

  const locations = await provider.listLocations({
    organizationId: input.organizationId,
  });
  const matched = locations.find(
    (location) => location.resourceName === parsed.resourceName
  );
  if (!matched) return gate;

  await persistListingVerification({
    externalId: gate.externalId,
    verification: matched.verification,
    placeId: matched.placeId,
  });

  // Bust the per-request cache by reading again after write — `cache()` returns
  // the first result in this request, so build the gate from what we just wrote.
  const verification = toListingVerification(matched.verification);
  const blocked = isListingWriteBlocked(verification, gate.externalId);
  return {
    blocked,
    verification,
    externalId: gate.externalId,
    message: blocked
      ? "Google still needs this profile verified. Finish that once so posts, replies, photos, and profile updates can go live smoothly."
      : null,
  };
}
