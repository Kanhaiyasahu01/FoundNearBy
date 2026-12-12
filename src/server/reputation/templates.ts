import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";

export type ReplyTemplateView = {
  id: string;
  title: string;
  body: string;
  sortOrder: number;
};

const TEMPLATE_LIMIT = 30;

/**
 * List reply templates for a business (bounded). Newest sortOrder first.
 */
export async function listReplyTemplates(
  businessId: string
): Promise<ReplyTemplateView[]> {
  const rows = await prisma.replyTemplate.findMany({
    where: { businessId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    take: TEMPLATE_LIMIT,
    select: { id: true, title: true, body: true, sortOrder: true },
  });
  return rows;
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(4096),
});

/**
 * Create a reply template. Caller authorized the business. Caps at TEMPLATE_LIMIT.
 */
export async function createReplyTemplate(
  businessId: string,
  input: { title: string; body: string }
): Promise<ReplyTemplateView | { error: string }> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid template" };
  }
  const count = await prisma.replyTemplate.count({ where: { businessId } });
  if (count >= TEMPLATE_LIMIT) {
    return { error: `You can save up to ${TEMPLATE_LIMIT} templates` };
  }
  const row = await prisma.replyTemplate.create({
    data: {
      businessId,
      title: parsed.data.title,
      body: parsed.data.body,
      sortOrder: count,
    },
    select: { id: true, title: true, body: true, sortOrder: true },
  });
  return row;
}

/**
 * Delete one template owned by the business. No-op if missing.
 */
export async function deleteReplyTemplate(
  businessId: string,
  templateId: string
): Promise<void> {
  await prisma.replyTemplate.deleteMany({
    where: { id: templateId, businessId },
  });
}
