import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { DemoStateStore } from "@/server/channels/gbp/demo/provider";
import type { DemoState } from "@/server/channels/gbp/demo/state";

/** Demo listings in the database, so the web server and the worker see the same data. */
export const prismaDemoStore: DemoStateStore = {
  async load(organizationId) {
    const row = await prisma.demoListing.findUnique({ where: { organizationId }, select: { state: true } });
    return row ? (row.state as unknown as DemoState) : null;
  },
  async save(organizationId, state) {
    const json = state as unknown as Prisma.InputJsonValue;
    await prisma.demoListing.upsert({
      where: { organizationId },
      create: { organizationId, state: json },
      update: { state: json },
    });
  },
};
