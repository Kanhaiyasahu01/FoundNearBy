import type { Prisma } from "@/generated/prisma/client";

/**
 * Leaves out the Tools test tool's runs (`source: dev_tool`). Every test run ends FAILED while no builder is
 * connected, so ten runs would put ten "failed" items in the owner's "Needs you". The tool page lists its own runs.
 * An agent's suggestion or an owner's click is never left out. Safe on rows of every other type: the type check
 * comes first, so their payloads are never looked at.
 */
export const NOT_WEBSITE_TEST_RUN: Prisma.ActionWhereInput = {
  NOT: { AND: [{ type: "WEBSITE_GENERATE" }, { payload: { path: ["source"], equals: "dev_tool" } }] },
};
