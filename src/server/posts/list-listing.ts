import "server-only";

import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { googleAccess } from "@/server/channels/gbp/google-access";
import type { GbpLocalPost } from "@/server/channels/gbp/types";

export type ListingPostView = {
  name: string;
  summary: string;
  state: string | null;
  createTime: string | null;
  /** Photo attached to the post as read back; null when none. */
  imageUrl: string | null;
  /** Update, event or offer as read back from the listing. */
  topic: "STANDARD" | "EVENT" | "OFFER";
  isTestData: boolean;
};

/**
 * List recent posts on the linked listing (provider-backed). Empty when
 * unlinked or posts unsupported — never invents Google posts.
 */
export async function listListingPosts(
  businessId: string,
  organizationId: string
): Promise<readonly ListingPostView[]> {
  const target = await loadGbpTarget(businessId);
  if (!target) return [];
  // An unverified listing: no Google call is made until it is verified.
  if (!(await googleAccess(businessId)).allowed) return [];

  const ready = await resolveGbpRead(organizationId, target.externalRef);
  if ("unavailable" in ready) return [];
  if (ready.provider.capabilities().posts !== "supported") return [];

  let posts: readonly GbpLocalPost[] = [];
  try {
    posts = await ready.provider.listLocalPosts(
      { organizationId },
      ready.resourceName
    );
  } catch {
    return [];
  }

  const isTestData = ready.provider.isSandbox;
  return posts.slice(0, 20).map((p) => ({
    name: p.name,
    summary: (p.summary ?? "").trim() || "(no text)",
    state: p.state,
    createTime: p.createTime,
    imageUrl: p.imageUrl,
    // Google also has other topics (alerts); show those as plain updates.
    topic:
      p.topicType === "EVENT" || p.topicType === "OFFER"
        ? p.topicType
        : "STANDARD",
    isTestData,
  }));
}
