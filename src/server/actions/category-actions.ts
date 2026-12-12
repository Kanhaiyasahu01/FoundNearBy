"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildCategoryProposal,
  type CategoryChange,
} from "@/server/actions/category-change";
import {
  loadGbpTarget,
  readRemoteContact,
  resolveGbp,
} from "@/server/actions/gbp-target";
import { serializeCategoryValue } from "@/server/actions/payload";
import { saveSuggestions, suggestionIdempotencyKey } from "@/server/actions/store";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { GbpError } from "@/server/channels/gbp/errors";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { GBP_CATEGORY_QUERY_PATTERN } from "@/server/channels/gbp/types";
import { allowCategorySearch } from "@/server/channels/gbp/search-limit";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;
const BACK = "/business#google-categories";

function backWithError(message: string): never {
  redirect(`/business?catError=${encodeURIComponent(message)}#google-categories`);
}

const changeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("add"),
    id: z.string().trim().min(1).max(160),
    name: z.string().trim().min(1).max(120),
  }),
  z.object({ kind: z.literal("remove"), id: z.string().trim().min(1).max(160) }),
]);

/**
 * Owner asks to add or remove ONE additional Google category. Nothing is sent to
 * Google here: this reads the listing fresh, builds the whole new set (the
 * primary always comes from Google, never from the form), and creates an
 * awaiting-approval action the owner reviews and approves (ADR 0025). Every
 * input is checked server-side; the business comes from the session.
 */
export async function proposeCategoryChangeAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");

  const kind = formData.get("kind");
  const parsed = changeSchema.safeParse(
    kind === "remove"
      ? { kind, id: formData.get("id") }
      : { kind, id: formData.get("id"), name: formData.get("name") }
  );
  if (!parsed.success) backWithError("That category change is not valid.");
  const change: CategoryChange = parsed.data;

  const target = await loadGbpTarget(business.id);
  if (!target) backWithError("Connect your Google profile first.");
  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready) {
    backWithError("This Google connection cannot update categories.");
  }

  let remote;
  try {
    remote = await readRemoteContact(ready, target.organizationId);
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    backWithError("Could not reach Google right now. Try again in a moment.");
  }
  if (!remote) backWithError("That Google profile is no longer on your Google account.");

  const proposal = buildCategoryProposal(remote.categories, change);
  if (!proposal.ok) backWithError(proposal.error);

  const value = serializeCategoryValue(proposal.value);
  const current = serializeCategoryValue(proposal.current);
  const verb =
    change.kind === "add" ? `Add ${change.name}` : "Remove an extra category";
  const suggestion = {
    field: "categories" as const,
    value,
    current,
    title: "Update categories on Google",
    detail: `${verb}. Your main category stays the same.`,
    severity: "LOW" as const,
  };
  await saveSuggestions({
    businessId: business.id,
    externalRef: target.externalRef,
    // Detection never owns categories, so nothing else is closed out here.
    checkedFields: [],
    suggestions: [suggestion],
  });

  const action = await prisma.action.findUnique({
    where: {
      idempotencyKey: suggestionIdempotencyKey(
        business.id,
        target.externalRef,
        suggestion
      ),
    },
    select: { id: true, businessId: true },
  });
  if (!action || action.businessId !== business.id) redirect(BACK);
  redirect(`/actions/${action.id}`);
}

/** What the live category search returns to the browser (ids and display names only). */
export type CategorySearchResult =
  | { ok: true; results: { id: string; name: string }[] }
  | { ok: false; error: string };

/**
 * Live category search for the picker (called after the browser's debounce).
 * Read-only. The business comes from the session; the text is length-checked
 * here and again by the wire client; and a per-business limit stops a runaway
 * client from spending the project's Google quota.
 */
export async function searchCategoriesAction(
  query: string
): Promise<CategorySearchResult> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) return { ok: false, error: "Finish setting up your business first." };

  const text =
    typeof query === "string" ? query.trim().replace(/\s+/g, " ").slice(0, 60) : "";
  // Too short, or only symbols: nothing to search, which reads as "no matches".
  if (!GBP_CATEGORY_QUERY_PATTERN.test(text)) return { ok: true, results: [] };

  const provider = getGbpProvider();
  if (!provider || provider.capabilities().categories !== "supported") {
    return { ok: false, error: "Category search is not available on this connection." };
  }
  const target = await loadGbpTarget(business.id);
  if (!target) return { ok: false, error: "Connect your Google profile first." };

  if (!allowCategorySearch(business.id)) {
    return { ok: false, error: "Searching too fast. Wait a few seconds and try again." };
  }
  try {
    const found = await provider.searchCategories(
      { organizationId: target.organizationId },
      text
    );
    return {
      ok: true,
      results: found.map((c) => ({ id: c.id, name: c.displayName })),
    };
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    return { ok: false, error: "Could not reach Google right now. Try again in a moment." };
  }
}
