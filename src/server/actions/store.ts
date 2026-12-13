import "server-only";

import { createHash } from "node:crypto";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import type {
  ActionStatus,
  EvidenceLevel,
} from "@/generated/prisma/enums";
import {
  recommendationKey,
  type GbpSuggestion,
} from "@/server/actions/gbp-diff";
import {
  approvedPayloadSchema,
  gbpActionPayloadSchema,
  type GbpField,
} from "@/server/actions/payload";
import { assertTransition } from "@/server/actions/status";
import { effectiveButton, type PostButton } from "@/server/posts/button";
import { PLACE_ACTION_LABEL } from "@/server/placeactions/model";
import { approvedWebsiteSchema, websitePayloadSchema } from "@/server/website/payload";
import { approvedPlaceActionSchema, placeActionPayloadSchema } from "@/server/placeactions/payload";
import {
  describePostFacts,
  type PostFact,
  type PostTopic,
} from "@/server/posts/topic";
import { isTestBackendExternalId } from "@/server/channels/gbp/connection";
import {
  approvedMediaCreateSchema,
  describeMediaDetails,
  mediaCreatePayloadSchema,
} from "@/server/media/payload";
import {
  approvedLocalPostSchema,
  localPostPayloadSchema,
} from "@/server/posts/payload";
import {
  approvedReviewReplySchema,
  reviewReplyPayloadSchema,
  type ProposedBy,
} from "@/server/reputation/payload";

function shortHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

/**
 * Stable identity of one proposed change. Same business, listing, field,
 * target value and observed Google value = same action, so re-running detection
 * can never stack duplicates, while a *new* drift gets a new action.
 */
export function suggestionIdempotencyKey(
  businessId: string,
  externalRef: string,
  suggestion: Pick<GbpSuggestion, "field" | "value" | "current">
): string {
  return [
    "gbp",
    businessId,
    shortHash(externalRef),
    suggestion.field,
    shortHash(suggestion.value),
    shortHash(suggestion.current ?? ""),
  ].join(":");
}

export type SaveSuggestionsInput = {
  businessId: string;
  externalRef: string;
  /** Fields that were compared this run (so a now-matching field is closed out). */
  checkedFields: readonly GbpField[];
  suggestions: readonly GbpSuggestion[];
};

/**
 * Persist one detection run: open an action per new difference, leave existing
 * ones (including dismissed ones) alone, and close out suggestions that no
 * longer apply. Idempotent: running it twice with the same input changes
 * nothing the second time.
 *
 * Evidence is `CONNECTED` only for real Google; a test backend is recorded as
 * `CANONICAL` so it never reads as evidence about a real listing.
 */
export async function saveSuggestions(
  input: SaveSuggestionsInput
): Promise<{ created: number; createdIds: string[] }> {
  const evidenceLevel: EvidenceLevel = isTestBackendExternalId(input.externalRef)
    ? "CANONICAL"
    : "CONNECTED";
  const keys = input.suggestions.map((s) =>
    suggestionIdempotencyKey(input.businessId, input.externalRef, s)
  );

  return prisma.$transaction(async (tx) => {
    const existing = await tx.action.findMany({
      where: { idempotencyKey: { in: keys } },
      select: { idempotencyKey: true },
    });
    const known = new Set(existing.map((row) => row.idempotencyKey));

    let created = 0;
    const createdIds: string[] = [];
    for (const [index, suggestion] of input.suggestions.entries()) {
      const key = keys[index];
      if (known.has(key)) continue;

      const recommendation = await tx.recommendation.upsert({
        where: {
          businessId_key: {
            businessId: input.businessId,
            key: recommendationKey(suggestion.field),
          },
        },
        update: {
          title: suggestion.title,
          detail: suggestion.detail,
          severity: suggestion.severity,
          evidenceLevel,
          status: "OPEN",
        },
        create: {
          businessId: input.businessId,
          key: recommendationKey(suggestion.field),
          title: suggestion.title,
          detail: suggestion.detail,
          severity: suggestion.severity,
          evidenceLevel,
        },
        select: { id: true },
      });

      // A newer difference replaces an older proposal the owner never decided on.
      await tx.action.updateMany({
        where: { recommendationId: recommendation.id, status: "AWAITING_APPROVAL" },
        data: { status: "DISMISSED", lastError: "Replaced by a newer suggestion" },
      });

      const row = await tx.action.create({
        data: {
          businessId: input.businessId,
          recommendationId: recommendation.id,
          type: "GBP_PROFILE_UPDATE",
          channel: "GOOGLE_BUSINESS_PROFILE",
          idempotencyKey: key,
          externalRef: input.externalRef,
          payload: {
            field: suggestion.field,
            value: suggestion.value,
            current: suggestion.current,
          },
        },
        select: { id: true },
      });
      createdIds.push(row.id);
      created += 1;
    }

    // Fields that now match: drop undecided proposals and mark the gap resolved.
    const stillDiffering = new Set(input.suggestions.map((s) => s.field));
    const resolvedKeys = input.checkedFields
      .filter((field) => !stillDiffering.has(field))
      .map(recommendationKey);
    if (resolvedKeys.length > 0) {
      const resolved = await tx.recommendation.findMany({
        where: { businessId: input.businessId, key: { in: resolvedKeys }, status: "OPEN" },
        select: { id: true },
      });
      if (resolved.length > 0) {
        const ids = resolved.map((row) => row.id);
        await tx.action.updateMany({
          where: { recommendationId: { in: ids }, status: "AWAITING_APPROVAL" },
          data: { status: "DISMISSED", lastError: "Google now matches your profile" },
        });
        await tx.recommendation.updateMany({
          where: { id: { in: ids } },
          data: { status: "RESOLVED" },
        });
      }
    }

    return { created, createdIds };
  });
}

/** One action as the UI needs it; never a Prisma model. */
export type ActionView = {
  id: string;
  kind: "profile" | "review_reply" | "local_post" | "media_create" | "place_action_link" | "website_generate";
  status: ActionStatus;
  /** Profile field when `kind === "profile"`; null for review replies / posts / media. */
  field: GbpField | null;
  /** What we will send (approved value once approved, else the proposal / draft). */
  value: string;
  /** What Google said when we looked (profile value or review text). */
  current: string | null;
  reviewerDisplayName: string | null;
  starRating: number | null;
  proposedBy: ProposedBy | null;
  /** Photo on a local post (public https URL); null for every other kind. */
  imageUrl: string | null;
  /** The photo's Google name when a post's photo came from the listing; null otherwise. */
  photoMediaName: string | null;
  /** True when the agent wanted a photo for this post, found none, and none was added yet. */
  needsPhoto: boolean;
  /** What kind of photo fits a post that needs one ("diwali offer"); null otherwise. */
  photoHint: string | null;
  /** Why an agent reply waits for the owner even under automatic sending (too like an earlier reply, or an old review); null otherwise. */
  heldNote: string | null;
  /** A review reply in another language: its name, and what the review and the draft say in English. Null otherwise. */
  language?: string | null;
  reviewEnglish?: string | null;
  replyEnglish?: string | null;
  /** Topic of a local post (update, event, offer); null for every other kind. */
  topic: PostTopic | null;
  /** Owner-typed facts of an event or offer, labelled for display; empty otherwise. */
  postFacts: PostFact[];
  /** The button on a post (as approved, or as drafted while waiting); null for no button and for every other kind. */
  button: { type: PostButton; url: string | null } | null;
  /** When a post is set to go live (ISO), as approved or proposed; null for everything else. */
  scheduledFor: string | null;
  title: string;
  detail: string;
  lastError: string | null;
  /** True when the listing belongs to a test backend (sandbox), not real Google. */
  isTestData: boolean;
  /** True when automation policy approved this action (not a human click). */
  autoApproved: boolean;
  /** Owner cleared this auto-send from the Agent activity badge (UX only). */
  ownerAcknowledgedAt: Date | null;
  createdAt: Date;
  submittedAt: Date | null;
  verifiedAt: Date | null;
};

const actionSelect = {
  id: true,
  type: true,
  status: true,
  payload: true,
  approvedPayload: true,
  autoApproved: true,
  ownerAcknowledgedAt: true,
  externalRef: true,
  lastError: true,
  createdAt: true,
  submittedAt: true,
  verifiedAt: true,
  recommendation: { select: { title: true, detail: true } },
} as const;

type ActionRow = {
  id: string;
  type: string;
  status: ActionStatus;
  payload: unknown;
  approvedPayload: unknown;
  autoApproved: boolean;
  ownerAcknowledgedAt: Date | null;
  externalRef: string;
  lastError: string | null;
  createdAt: Date;
  submittedAt: Date | null;
  verifiedAt: Date | null;
  recommendation: { title: string; detail: string };
};

/**
 * Prisma `where` matching `matchesUnreviewedAgentActivity` in agent-activity.ts.
 * Keep both in sync so badge count and inbox list agree.
 */
const UNREVIEWED_AGENT_WHERE = {
  autoApproved: true,
  ownerAcknowledgedAt: null,
  status: { in: ["SUBMITTED", "VERIFIED"] as ActionStatus[] },
} as const;

/** Row -> view. A row whose JSON no longer parses is dropped (null), not rendered half-broken. */
function toView(row: ActionRow): ActionView | null {
  const base = {
    imageUrl: null as string | null,
    photoMediaName: null as string | null,
    needsPhoto: false,
    photoHint: null as string | null,
    heldNote: null as string | null,
    language: null as string | null,
    reviewEnglish: null as string | null,
    replyEnglish: null as string | null,
    topic: null as PostTopic | null,
    postFacts: [] as PostFact[],
    button: null as { type: PostButton; url: string | null } | null,
    scheduledFor: null as string | null,
    id: row.id,
    status: row.status,
    title: row.recommendation.title,
    detail: row.recommendation.detail,
    lastError: row.lastError,
    isTestData: isTestBackendExternalId(row.externalRef),
    autoApproved: row.autoApproved,
    ownerAcknowledgedAt: row.ownerAcknowledgedAt,
    createdAt: row.createdAt,
    submittedAt: row.submittedAt,
    verifiedAt: row.verifiedAt,
  };

  if (row.type === "GBP_REVIEW_REPLY") {
    const proposal = reviewReplyPayloadSchema.safeParse(row.payload);
    if (!proposal.success) return null;
    const approved = approvedReviewReplySchema.safeParse(row.approvedPayload);
    return {
      ...base,
      kind: "review_reply",
      field: null,
      value: approved.success ? approved.data.reply : proposal.data.reply,
      current: proposal.data.reviewComment,
      reviewerDisplayName: proposal.data.reviewerDisplayName,
      starRating: proposal.data.starRating,
      proposedBy: proposal.data.proposedBy,
      language: proposal.data.language ?? null,
      reviewEnglish: proposal.data.reviewEnglish ?? null,
      // The meaning is of the AI draft, so it is dropped once the owner sends different words.
      replyEnglish:
        !approved.success || approved.data.reply === proposal.data.reply ? (proposal.data.replyEnglish ?? null) : null,
      heldNote: proposal.data.holdReason === "language"
        ? `This reply may not be in the customer's language${proposal.data.language ? ` (${proposal.data.language})` : ""}, so it waits for you to read it.`
        : proposal.data.holdReason === "wording"
          ? "Check the meaning of this reply before it goes: it may break a reply rule."
          : proposal.data.tooSimilar
        ? "This reply sounds a lot like one you already sent, so it waits for you to read it first."
        : proposal.data.backlog
          ? "This is an older review. We draft a few of these a day, and you approve each one."
          : null,
    };
  }

  if (row.type === "GBP_LOCAL_POST") {
    const proposal = localPostPayloadSchema.safeParse(row.payload);
    if (!proposal.success) return null;
    const approved = approvedLocalPostSchema.safeParse(row.approvedPayload);
    const scheduledFor =
      approved.success && approved.data.scheduledFor
        ? approved.data.scheduledFor
        : proposal.data.scheduledFor;
    const scheduleNote =
      scheduledFor != null
        ? `Scheduled for ${new Date(scheduledFor).toLocaleString()}`
        : null;
    return {
      ...base,
      kind: "local_post",
      field: null,
      scheduledFor: scheduledFor ?? null,
      value: approved.success ? approved.data.summary : proposal.data.summary,
      current: scheduleNote,
      reviewerDisplayName: null,
      starRating: null,
      proposedBy: proposal.data.proposedBy ?? null,
      imageUrl:
        (approved.success ? approved.data.imageUrl : proposal.data.imageUrl) ??
        null,
      photoMediaName: (approved.success ? approved.data.photoMediaName : proposal.data.photoMediaName) ?? null,
      // Asked for a photo and none added yet (the owner may still approve without one).
      needsPhoto: !(approved.success ? approved.data.imageUrl : proposal.data.imageUrl) && proposal.data.photoWanted === true,
      photoHint: proposal.data.photoHint ?? null,
      topic: (approved.success ? approved.data : proposal.data).topicType,
      postFacts: describePostFacts(approved.success ? approved.data : proposal.data),
      button: (() => {
        const source = approved.success ? approved.data : proposal.data;
        // An offer post has no button: Google ignores it.
        if (source.topicType === "OFFER") return null;
        return effectiveButton({ type: source.callToActionType, url: source.callToActionUrl });
      })(),
    };
  }

  if (row.type === "GBP_MEDIA_CREATE") {
    const proposal = mediaCreatePayloadSchema.safeParse(row.payload);
    if (!proposal.success) return null;
    const approved = approvedMediaCreateSchema.safeParse(row.approvedPayload);
    const mediaScheduledFor = (approved.success ? approved.data.scheduledFor : proposal.data.scheduledFor) ?? null;
    return {
      ...base,
      kind: "media_create",
      field: null,
      // A photo in a drip shows when it goes live, like a scheduled post does.
      scheduledFor: mediaScheduledFor,
      value: approved.success ? approved.data.sourceUrl : proposal.data.sourceUrl,
      current: describeMediaDetails(
        approved.success ? approved.data : proposal.data
      ),
      reviewerDisplayName: null,
      starRating: null,
      proposedBy: null,
    };
  }

  if (row.type === "WEBSITE_GENERATE") {
    const proposal = websitePayloadSchema.safeParse(row.payload);
    if (!proposal.success) return null;
    const approved = approvedWebsiteSchema.safeParse(row.approvedPayload);
    const data = approved.success ? approved.data : proposal.data;
    return {
      ...base,
      kind: "website_generate",
      field: null,
      // The owner's own note for the builder (what they asked it to include), shown and editable until approval.
      value: data.instructions ?? "",
      current: null,
      reviewerDisplayName: null,
      starRating: null,
      proposedBy: null,
    };
  }

  if (row.type === "GBP_PLACE_ACTION_LINK") {
    const proposal = placeActionPayloadSchema.safeParse(row.payload);
    if (!proposal.success) return null;
    const approved = approvedPlaceActionSchema.safeParse(row.approvedPayload);
    const data = approved.success ? approved.data : proposal.data;
    return {
      ...base,
      kind: "place_action_link",
      field: null,
      value: data.uri,
      current: PLACE_ACTION_LABEL[data.placeActionType],
      reviewerDisplayName: null,
      starRating: null,
      proposedBy: null,
    };
  }

  const proposal = gbpActionPayloadSchema.safeParse(row.payload);
  if (!proposal.success) return null;
  const approved = approvedPayloadSchema.safeParse(row.approvedPayload);
  return {
    ...base,
    kind: "profile",
    field: proposal.data.field,
    value: approved.success ? approved.data.value : proposal.data.value,
    current: proposal.data.current,
    reviewerDisplayName: null,
    starRating: null,
    proposedBy: null,
  };
}

/** Most actions the centre ever lists; history beyond this is not needed on a phone. */
const LIST_LIMIT = 50;

/** Actions for one business, newest first. One query; tenant-scoped by `businessId`. */
export async function listActions(businessId: string): Promise<ActionView[]> {
  const rows = await prisma.action.findMany({
    relationLoadStrategy: "join",
    where: { businessId },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: actionSelect,
  });
  return rows.flatMap((row) => toView(row) ?? []);
}

/** Most waiting actions the Ready list and its queue read at once (far above what one owner has). */
const WAITING_LIMIT = 100;

/**
 * Every action waiting for the owner's OK, oldest first (the caller orders them for display). One
 * query, tenant-scoped. A row whose JSON no longer parses is dropped, so use `countAwaitingApproval`
 * for the count shown to the owner.
 */
export async function listAwaitingActions(businessId: string): Promise<ActionView[]> {
  const rows = await prisma.action.findMany({
    relationLoadStrategy: "join",
    where: { businessId, status: "AWAITING_APPROVAL" },
    orderBy: { createdAt: "asc" },
    take: WAITING_LIMIT,
    select: actionSelect,
  });
  return rows.flatMap((row) => toView(row) ?? []);
}

/** One action, only if it belongs to `businessId`. */
export async function getAction(
  businessId: string,
  id: string
): Promise<ActionView | null> {
  const row = await prisma.action.findFirst({
    relationLoadStrategy: "join",
    where: { id, businessId },
    select: actionSelect,
  });
  return row ? toView(row) : null;
}

/** How many actions wait for the owner. A single indexed count. */
export function countAwaitingApproval(businessId: string): Promise<number> {
  return prisma.action.count({
    where: { businessId, status: "AWAITING_APPROVAL" },
  });
}

/** How many review-reply drafts wait on Reviews. One indexed count. */
export function countAwaitingReviewReplies(
  businessId: string
): Promise<number> {
  return prisma.action.count({
    where: {
      businessId,
      type: "GBP_REVIEW_REPLY",
      status: "AWAITING_APPROVAL",
    },
  });
}

/**
 * Badge count: autopilot sends that reached SUBMITTED/VERIFIED and the owner
 * has not acknowledged. One indexed count; request-scoped via React.cache.
 */
export const countUnreviewedAgentActivity = cache(
  async (businessId: string): Promise<number> => {
    return prisma.action.count({
      where: { businessId, ...UNREVIEWED_AGENT_WHERE },
    });
  }
);

/** Bounded list for the Agent activity inbox section (newest first). */
export async function listUnreviewedAgentActivity(
  businessId: string,
  take = 20
): Promise<ActionView[]> {
  const rows = await prisma.action.findMany({
    relationLoadStrategy: "join",
    where: { businessId, ...UNREVIEWED_AGENT_WHERE },
    orderBy: { createdAt: "desc" },
    take,
    select: actionSelect,
  });
  return rows.flatMap((row) => toView(row) ?? []);
}

/**
 * Move an action between statuses only if it is still in `from` (optimistic
 * concurrency: two clicks or two workers cannot both win). Returns whether
 * this call made the move. Pass `client` to run inside a caller's transaction
 * (approve and retry commit the status change together with their job).
 */
export async function transitionAction(
  id: string,
  from: ActionStatus,
  to: ActionStatus,
  data: {
    lastError?: string | null;
    /** Frozen owner snapshot — profile field patch or review reply; `null` clears. */
    approvedPayload?: Prisma.InputJsonValue | null;
    approvedById?: string | null;
    approvedAt?: Date | null;
    submittedAt?: Date | null;
    verifiedAt?: Date | null;
    /** Set when automation policy approved the action without a human click. */
    autoApproved?: boolean;
    /** Owner cleared Agent activity for this row (acknowledge or after delete). */
    ownerAcknowledgedAt?: Date | null;
    incrementAttempts?: boolean;
  } = {},
  client: Prisma.TransactionClient = prisma
): Promise<boolean> {
  assertTransition(from, to);
  const { incrementAttempts, approvedPayload, ...fields } = data;
  const result = await client.action.updateMany({
    where: { id, status: from },
    data: {
      status: to,
      ...fields,
      ...(approvedPayload !== undefined
        ? {
            approvedPayload:
              approvedPayload === null ? Prisma.DbNull : approvedPayload,
          }
        : {}),
      ...(incrementAttempts ? { attempts: { increment: 1 } } : {}),
    },
  });
  return result.count === 1;
}
