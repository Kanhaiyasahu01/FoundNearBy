"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  gbpActionPayloadSchema,
  parseServiceValue,
  serializeServiceValue,
} from "@/server/actions/payload";
import { suggestionIdempotencyKey } from "@/server/actions/store";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { draftServiceDescriptions } from "@/server/gbp-agent/draft-service-descriptions";
import { guardrailPackFor } from "@/server/guardrails/packs";
import { checkServiceDescription } from "@/server/guardrails/service-description";
import { isLlmConfigured } from "@/server/llm/config";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;
const actionIdSchema = z.string().trim().min(1).max(64);
const ALREADY_HANDLED = "ALREADY_HANDLED";

/**
 * "Draft descriptions with AI" on the services approval screen (ADR 0026).
 *
 * Fills ONLY the empty description boxes; text the owner typed is never
 * overwritten (it is checked, kept and saved). It sends nothing to Google and
 * approves nothing: the drafts come back into the same waiting request for the
 * owner to read, edit and approve (services are critical, ADR 0027).
 *
 * Everything the owner typed is checked first; if any fails nothing is saved.
 * Then, in ONE transaction, the descriptions are saved on the owner's own
 * services (what detection reads) and the waiting action's value is replaced,
 * with its idempotency key recomputed from the new value and the SAME "current".
 * That makes the next profile check produce the identical value and key, so it
 * finds this action instead of replacing it. If the action was already approved
 * or dismissed meanwhile, nothing changes.
 */
export async function draftServiceDescriptionsAction(
  formData: FormData
): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");

  const parsedId = actionIdSchema.safeParse(formData.get("actionId"));
  if (!parsedId.success) redirect("/actions");
  const action = await prisma.action.findFirst({
    where: {
      id: parsedId.data,
      businessId: business.id,
      type: "GBP_PROFILE_UPDATE",
      status: "AWAITING_APPROVAL",
    },
    select: { id: true, externalRef: true, payload: true },
  });
  if (!action) redirect("/actions");

  const back = `/actions/${action.id}`;
  const fail = (message: string): never =>
    redirect(`${back}?error=${encodeURIComponent(message)}`);

  const proposal = gbpActionPayloadSchema.safeParse(action.payload);
  const proposed =
    proposal.success && proposal.data.field === "services"
      ? parseServiceValue(proposal.data.value)
      : null;
  if (!proposal.success || !proposed) redirect(back);

  if (!isLlmConfigured()) fail("AI writing isn't switched on for this app yet.");

  // Everything the owner typed must pass the normal checks, or nothing is saved.
  const pack = guardrailPackFor(business.category);
  const rows = proposed.add.map((service, index) => {
    const typedRaw = formData.get(`description_${index}`);
    const typed = checkServiceDescription(
      typeof typedRaw === "string" ? typedRaw : (service.description ?? ""),
      pack
    );
    if (!typed.ok) fail(`${service.name}: ${typed.error}`);
    return { name: service.name, typed: typed.ok ? typed.text : "" };
  });

  // Descriptions are written ONLY for the services the owner has ticked (the same ticks the approval sends), and
  // only where the box is still empty. An unticked service gets no AI call and is not sent.
  const ticked = new Set(
    formData
      .getAll("service")
      .map((raw) => (typeof raw === "string" ? Number.parseInt(raw, 10) : Number.NaN))
      .filter((index) => Number.isInteger(index) && index >= 0 && index < rows.length)
  );
  if (ticked.size === 0) fail("Tick the services you offer first. Descriptions are written only for the ticked ones.");
  const empty = rows.filter((row, index) => ticked.has(index) && !row.typed).map((row) => row.name);
  if (empty.length === 0) fail("Every ticked service already has a description.");

  const draft = await draftServiceDescriptions({ business, names: empty });
  if (draft.status === "off") fail("AI writing isn't switched on for this app yet.");
  if (draft.status === "error") fail("Could not draft right now. Try again in a moment.");
  const drafts = draft.status === "ok" ? draft.drafts : new Map<string, string>();
  const failedCount = draft.status === "ok" ? draft.failed.length : 0;

  const final = rows.map((row) => ({
    name: row.name,
    description: row.typed || drafts.get(row.name) || "",
  }));
  // Keep what each proposed service already says about itself (where it came from, the quote that backs it): dropping
  // it would turn every service Google lists into an ordinary one that starts ticked.
  const value = serializeServiceValue({
    add: final.map((row, index) => {
      const { source, evidence } = proposed.add[index];
      return {
        name: row.name,
        ...(row.description ? { description: row.description } : {}),
        ...(source ? { source } : {}),
        ...(evidence ? { evidence } : {}),
      };
    }),
  });
  const next = {
    field: "services" as const,
    value,
    current: proposal.data.current,
  };
  const newKey = suggestionIdempotencyKey(business.id, action.externalRef, next);

  try {
    await prisma.$transaction(async (tx) => {
      // The owner's own services hold the descriptions (what detection reads).
      for (const row of final) {
        await tx.service.updateMany({
          where: {
            businessId: business.id,
            name: { equals: row.name, mode: "insensitive" },
          },
          data: { description: row.description || null },
        });
      }
      // If another action already holds this exact value, keep this one's key.
      const holder = await tx.action.findUnique({
        where: { idempotencyKey: newKey },
        select: { id: true },
      });
      const moved = await tx.action.updateMany({
        where: {
          id: action.id,
          businessId: business.id,
          type: "GBP_PROFILE_UPDATE",
          status: "AWAITING_APPROVAL",
        },
        data: {
          payload: next,
          ...(holder && holder.id !== action.id ? {} : { idempotencyKey: newKey }),
        },
      });
      // Already approved or dismissed meanwhile: undo the description saves too.
      if (moved.count === 0) throw new Error(ALREADY_HANDLED);
    });
  } catch (error) {
    if (error instanceof Error && error.message === ALREADY_HANDLED) {
      fail("That request was already handled, so nothing changed.");
    }
    throw error;
  }

  // The ticks come back too, so the owner's choice survives the round trip (the page would otherwise reset them).
  redirect(`${back}?drafted=${drafts.size}&failed=${failedCount}&ticked=${[...ticked].sort((a, b) => a - b).join(".")}`);
}
