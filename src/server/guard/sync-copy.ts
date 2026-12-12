import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { collapse } from "@/server/actions/gbp-diff";
import { normalizePhone } from "@/server/business/contact-format";
import {
  GBP_SERVICE_NAME_MAX,
  type GbpLocation,
  type GbpRegularHours,
} from "@/server/channels/gbp/types";
import { parseServicesData, type GuardField } from "@/server/guard/snapshot";

/** Most services the working copy holds (the loaders read at most this many). */
const MAX_SERVICES = 100;

/** What the copy holds now, as far as the sync needs to compare it. */
export type CopyState = {
  name: string;
  description: string | null;
  website: string | null;
  phone: string | null;
  services: readonly { name: string }[];
};

/** A change the guard just recorded; only services carry names the sync needs. */
export type SyncChange = {
  field: GuardField;
  beforeData?: unknown;
  afterData?: unknown;
};

/** The writes that make the working copy match Google (ADR 0031). */
export type CopyPlan = {
  business: { name?: string; description?: string | null; website?: string | null };
  location: {
    phone?: string;
    regularHours?: GbpRegularHours | null;
    address?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    locality?: string;
  };
  addServices: string[];
  deleteServices: string[];
};

function serviceKey(name: string): string {
  return collapse(name).toLowerCase();
}

/**
 * Plan how to refresh the working copy from what Google shows now (ADR 0031: Google
 * leads, on conflict Google wins). Pure. Rules that keep the product's entry gates intact:
 *
 * - Name, description, website and hours: copy what Google shows (nothing, if Google has
 *   nothing). A name is never blanked.
 * - Phone: copied when Google has a number we can normalise; never blanked, because the
 *   product's entry gate needs a phone or WhatsApp number.
 * - Address parts: only when Google returns an address (service-area businesses hide it),
 *   and `city` is never blanked.
 * - `Business.category` is NOT touched: the healthcare and legal guardrail packs are chosen
 *   from the owner's own label, and Google's display name could silently drop a pack.
 * - Services: names on Google that the copy lacks are added; a service is deleted only when
 *   the guard just saw Google remove it, never one that was never on Google, and never the
 *   last one (the entry gate needs at least one).
 */
export function planCopySync(
  copy: CopyState,
  location: GbpLocation,
  changes: readonly SyncChange[]
): CopyPlan {
  const plan: CopyPlan = { business: {}, location: {}, addServices: [], deleteServices: [] };

  const title = collapse(location.title ?? "");
  if (title && title !== copy.name) plan.business.name = title;

  const description = location.description?.trim() || null;
  if (description !== copy.description) plan.business.description = description;
  const website = location.websiteUri?.trim() || null;
  if (website !== copy.website) plan.business.website = website;

  // Hours are always copied (null means Google shows none); compared when applied.
  plan.location.regularHours = location.regularHours;

  const phone = location.primaryPhone ? normalizePhone(location.primaryPhone) : null;
  if (phone && phone !== copy.phone) plan.location.phone = phone;

  const address = location.address;
  if (address) {
    const line = address.lines.map((l) => l.trim()).filter(Boolean).join(", ");
    if (line) plan.location.address = line;
    if (address.locality?.trim()) plan.location.city = address.locality.trim();
    if (address.region?.trim()) plan.location.state = address.region.trim();
    if (address.postalCode?.trim()) plan.location.postalCode = address.postalCode.trim();
  }

  const have = new Set(copy.services.map((s) => serviceKey(s.name)));
  const onGoogle = new Set<string>();
  for (const raw of location.serviceNames) {
    const name = collapse(raw);
    if (!name || name.length > GBP_SERVICE_NAME_MAX) continue;
    const key = serviceKey(name);
    if (onGoogle.has(key)) continue;
    onGoogle.add(key);
    if (!have.has(key)) plan.addServices.push(name);
  }

  // Delete only what the guard saw Google remove in this very sync.
  const removed = new Set<string>();
  for (const change of changes) {
    if (change.field !== "services") continue;
    const before = parseServicesData(change.beforeData);
    const after = parseServicesData(change.afterData);
    if (!before || !after) continue;
    const afterKeys = new Set(after.map(serviceKey));
    for (const name of before) if (!afterKeys.has(serviceKey(name))) removed.add(serviceKey(name));
  }
  const doomed = copy.services.filter(
    (s) => removed.has(serviceKey(s.name)) && !onGoogle.has(serviceKey(s.name))
  );
  const remaining = copy.services.length - doomed.length + plan.addServices.length;
  // Never leave the copy without a service.
  if (remaining > 0) plan.deleteServices = doomed.map((s) => s.name);

  if (copy.services.length - plan.deleteServices.length + plan.addServices.length > MAX_SERVICES) {
    plan.addServices = plan.addServices.slice(
      0,
      Math.max(0, MAX_SERVICES - (copy.services.length - plan.deleteServices.length))
    );
  }
  return plan;
}

/**
 * Refresh the working copy from the listing Google shows now. Writes ONLY our database,
 * never Google. Scoped to one business; the primary location is the one that mirrors the
 * listing. Returns whether anything changed.
 */
export async function syncWorkingCopy(input: {
  businessId: string;
  location: GbpLocation;
  changes: readonly SyncChange[];
}): Promise<{ changed: boolean }> {
  const { businessId, location, changes } = input;

  const row = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      name: true,
      description: true,
      website: true,
      services: { orderBy: { sortOrder: "asc" }, take: MAX_SERVICES, select: { name: true, sortOrder: true } },
      locations: {
        where: { isPrimary: true },
        take: 1,
        select: { id: true, phone: true, regularHours: true },
      },
    },
  });
  const primary = row?.locations[0];
  if (!row || !primary) return { changed: false };

  const plan = planCopySync(
    { name: row.name, description: row.description, website: row.website, phone: primary.phone, services: row.services },
    location,
    changes
  );

  const hoursChanged =
    JSON.stringify(plan.location.regularHours ?? null) !== JSON.stringify(primary.regularHours ?? null);
  const { regularHours, ...locationFields } = plan.location;
  const locationData: Prisma.LocationUpdateInput = {
    ...locationFields,
    ...(hoursChanged
      ? { regularHours: regularHours === null ? Prisma.DbNull : (regularHours as Prisma.InputJsonValue) }
      : {}),
  };

  const businessChanged = Object.keys(plan.business).length > 0;
  const locationChanged = Object.keys(locationData).length > 0;
  if (!businessChanged && !locationChanged && plan.addServices.length === 0 && plan.deleteServices.length === 0) {
    return { changed: false };
  }

  await prisma.$transaction(async (tx) => {
    if (businessChanged) await tx.business.update({ where: { id: businessId }, data: plan.business });
    if (locationChanged) await tx.location.update({ where: { id: primary.id }, data: locationData });
    if (plan.deleteServices.length > 0) {
      await tx.service.deleteMany({ where: { businessId, name: { in: plan.deleteServices } } });
    }
    if (plan.addServices.length > 0) {
      const last = row.services.reduce((max, s) => Math.max(max, s.sortOrder), -1);
      await tx.service.createMany({
        data: plan.addServices.map((name, index) => ({ businessId, name, sortOrder: last + 1 + index })),
        skipDuplicates: true,
      });
    }
  });
  return { changed: true };
}
