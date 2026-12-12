import "server-only";

import { prisma } from "@/lib/prisma";
import { GBP_MAX_NEW_SERVICES_PER_WRITE } from "@/server/channels/gbp/types";

/** One service's approved description (null clears it). */
export type ServiceDescriptionUpdate = {
  name: string;
  description: string | null;
};

/**
 * Remember approved service descriptions on the owner's own profile, matched by
 * business and service name (ignoring case). Descriptions are checked by
 * `checkServiceDescription` before this is called; nothing here trusts the
 * browser, and the business id comes from the session. A name with no matching
 * service is skipped, never created. Bounded by the most services one approval
 * carries.
 */
export async function saveServiceDescriptions(
  businessId: string,
  updates: readonly ServiceDescriptionUpdate[]
): Promise<void> {
  const bounded = updates.slice(0, GBP_MAX_NEW_SERVICES_PER_WRITE);
  if (bounded.length === 0) return;
  await prisma.$transaction(
    bounded.map((update) =>
      prisma.service.updateMany({
        where: { businessId, name: { equals: update.name, mode: "insensitive" } },
        data: { description: update.description },
      })
    )
  );
}
