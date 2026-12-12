import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { maybeAutoApproveActions } from "@/server/automation/auto-approve";
import type { PostButton } from "@/server/posts/button";
import { localPostPayloadSchema } from "@/server/posts/payload";
import { createPostActions } from "@/server/posts/series-store";

/**
 * Store agent-written post texts as AWAITING_APPROVAL actions, one per slot, and
 * (only when `autoApprove`) let the business's automation policy approve them.
 *
 * Shared by the owner-triggered "Write with AI" job and the autopilot so both
 * create identical, `proposedBy: "agent"` drafts. Idempotent per `batch`: when
 * its keys already exist the call is a no-op. `autoApprove` must be false for
 * anything the owner asked for by hand (they expect to review it) and true only
 * for autopilot runs; the policy still decides, and defaults to asking.
 */
export async function saveAgentPostDrafts(input: {
  businessId: string;
  externalRef: string;
  title: string;
  batch: string;
  seriesId: string | null;
  /** Publish instant (ISO) per text, or null for "after approval". */
  schedule: readonly (string | null)[];
  texts: readonly string[];
  /** Same photo on every draft, or null. */
  imageUrl?: string | null;
  /** A photo per draft (the agent picked from the listing), taking the place of `imageUrl` for that draft; null = none picked. */
  photos?: readonly ({ url: string; mediaName: string | null } | null)[];
  /** The Google name of that photo when it is one already on the listing. */
  photoMediaName?: string | null;
  /**
   * The agent wanted a photo for these posts and found none, so each draft is marked as needing one
   * (with what kind would fit) and the owner is asked to add it before or at approval.
   */
  photoWanted?: { hint: string | null } | null;
  /** The button every draft starts with (Call when the listing has a phone). The owner can change it when approving. */
  button?: PostButton | null;
  autoApprove: boolean;
}): Promise<void> {
  const { businessId, batch, seriesId, schedule, texts } = input;

  const payloads = texts.map((summary, i) => {
    const photo = input.photos ? (input.photos[i] ?? null) : input.imageUrl ? { url: input.imageUrl, mediaName: input.photoMediaName ?? null } : null;
    return localPostPayloadSchema.parse({
      summary,
      callToActionUrl: null,
      callToActionType: input.button ?? null,
      imageUrl: photo?.url ?? null,
      photoMediaName: photo?.mediaName ?? null,
      ...(input.photoWanted && !photo ? { photoWanted: true, photoHint: input.photoWanted.hint } : {}),
      topicType: "STANDARD",
      scheduledFor: schedule[i] ?? null,
      proposedBy: "agent",
      ...(seriesId
        ? { seriesId, seriesIndex: i + 1, seriesTotal: texts.length }
        : {}),
    });
  });

  let ids: string[];
  try {
    ids = await createPostActions({
      businessId,
      externalRef: input.externalRef,
      title: input.title,
      batch,
      payloads,
    });
  } catch (error) {
    // Unique key already taken = an earlier run of this batch committed.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return;
    }
    throw error;
  }

  if (input.autoApprove) await maybeAutoApproveActions(businessId, ids);
}
