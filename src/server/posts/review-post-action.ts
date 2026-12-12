"use server";

import { redirect } from "next/navigation";
import { loadGbpTarget } from "@/server/actions/gbp-target";
import { getAction } from "@/server/actions/store";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import {
  formatReplyGuardrailError,
  guardrailPackFor,
  runReplyGuardrails,
} from "@/server/guardrails";
import { localPostPayloadSchema } from "@/server/posts/payload";
import { buildReviewSpotlight } from "@/server/posts/review-spotlight";
import {
  createPostActions,
  findPostActionIdByBatch,
} from "@/server/posts/series-store";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

/**
 * Owner turns a 4-5 star review into a draft Google post. The text is the
 * customer's own words (see `buildReviewSpotlight`); the review is read
 * server-side from the owner's own review action, never from the form. Healthcare
 * and legal listings are refused (patient/client testimonials are regulated).
 * Creates a draft awaiting approval; clicking twice opens the same draft.
 */
export async function draftPostFromReviewAction(
  formData: FormData
): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  const business = workspace.business;

  const actionId = String(formData.get("actionId") ?? "");
  const back = `/actions/${encodeURIComponent(actionId)}`;
  // A declaration (not an arrow const) so TypeScript narrows after `fail(...)`.
  function fail(message: string): never {
    redirect(`${back}?error=${encodeURIComponent(message)}`);
  }

  const review = actionId ? await getAction(business.id, actionId) : null;
  if (!review || review.kind !== "review_reply") {
    redirect("/actions");
  }

  const provider = getGbpProvider();
  if (!provider || provider.capabilities().posts !== "supported") {
    fail("Posts are not available on this connection");
  }
  const target = await loadGbpTarget(business.id);
  if (!target) fail("Connect Google first");

  const pack = guardrailPackFor(business.category);
  if (pack !== "general") {
    fail(
      "Customer reviews can't be turned into posts for healthcare or legal businesses"
    );
  }

  const spotlight = buildReviewSpotlight({
    starRating: review.starRating,
    comment: review.current,
    reviewerName: review.reviewerDisplayName,
  });
  if (!spotlight.ok) fail(spotlight.reason);

  const payload = localPostPayloadSchema.safeParse({
    summary: spotlight.summary,
    callToActionUrl: null,
    topicType: "STANDARD",
  });
  if (!payload.success) {
    fail(payload.error.issues[0]?.message ?? "This review can't become a post");
  }

  const guard = runReplyGuardrails({
    text: payload.data.summary,
    pack,
    subject: "post",
  });
  if (!guard.ok) fail(formatReplyGuardrailError(guard));

  const batch = `review-${review.id}`;
  const existing = await findPostActionIdByBatch(business.id, batch);
  if (existing) redirect(`/actions/${existing}`);

  const [createdId] = await createPostActions({
    businessId: business.id,
    externalRef: target.externalRef,
    title: "Publish Google post",
    batch,
    payloads: [payload.data],
  });
  redirect(`/actions/${createdId}`);
}
