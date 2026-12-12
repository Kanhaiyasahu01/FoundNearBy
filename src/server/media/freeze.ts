import {
  approvedMediaCreateSchema,
  mediaCreatePayloadSchema,
  type ApprovedMediaCreate,
} from "@/server/media/payload";

export type FrozenMedia =
  | {
      ok: true;
      approved: ApprovedMediaCreate;
      /** When the apply job should run; null means now. Never in the past. */
      runAt: Date | null;
    }
  | { ok: false; error: string };

/**
 * Turn a stored photo proposal into the snapshot the owner approves, and the only thing ever sent.
 * Everything the owner chose is kept (where the photo goes, its caption, when it goes live); the
 * one thing the owner may change on the approval screen is the photo link. A cover photo keeps no
 * caption (Google accepts none). Pure, and used by every way of approving a photo (one at a time
 * or a whole drip), so none of them can drop a field.
 */
export function freezeMediaCreate(proposalPayload: unknown, editedUrl: string | null, now = new Date()): FrozenMedia {
  const proposal = mediaCreatePayloadSchema.safeParse(proposalPayload);
  if (!proposal.success) return { ok: false, error: "This photo could not be read. Start again from Photos." };

  const sourceUrl = editedUrl?.trim() ? editedUrl.trim() : proposal.data.sourceUrl;
  const frozen = approvedMediaCreateSchema.safeParse({
    mediaFormat: "PHOTO",
    sourceUrl,
    category: proposal.data.category,
    description: proposal.data.category === "COVER" ? null : (proposal.data.description ?? null),
    scheduledFor: proposal.data.scheduledFor ?? null,
    batchId: proposal.data.batchId ?? null,
    tag: proposal.data.tag ?? null,
  });
  if (!frozen.success) return { ok: false, error: "Use a valid https image URL" };

  const when = frozen.data.scheduledFor ? new Date(frozen.data.scheduledFor) : null;
  // A time that has already passed means "now": the photo is not held back or lost.
  const runAt = when && when.getTime() > now.getTime() ? when : null;
  return { ok: true, approved: frozen.data, runAt };
}
