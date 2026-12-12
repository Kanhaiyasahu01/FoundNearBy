import type { WireLocation } from "@/server/channels/gbp/wire/schemas";
import { createAttributesRoutes } from "./attributes-replica";
import { LOCAL_ACCOUNT_NAME, LOCAL_CATEGORY_CATALOG, LOCAL_LOCATIONS } from "./fixtures";

/**
 * TEST-ONLY. An offline copy of Google's Business Profile HTTP API (locations,
 * categories, services, attributes) that enforces the rules real Google enforces, so
 * the REAL client and the real owner flows can be tested without a network. It is not
 * a backend: nothing in the app imports it, and the app only ever talks to Google.
 */

/** Bearer value the replica accepts. A fixed, public string: it protects nothing and unlocks only test data. */
export const LOCAL_REPLICA_TOKEN = "local-replica-token";

/** Host the shared REST client is pointed at; never resolved, requests are answered in-process. */
export const LOCAL_REPLICA_ORIGIN = "https://gbp-local-replica.invalid";

const DEFAULT_PAGE_SIZE = 10;

export type LocalReplicaOptions = {
  /** Largest page the replica returns. Tests lower it to exercise `nextPageToken`. */
  maxPageSize?: number;
  /** Locations to serve. Defaults to the shipped fixtures. */
  locations?: readonly WireLocation[];
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Google's `google.rpc.Status` error envelope, which the shared client already parses. */
function rpcError(status: number, code: string, message: string): Response {
  return json(status, { error: { code: status, status: code, message } });
}

/** Keep only the top-level fields named in `readMask`, as Google does. `name` is always returned. */
function applyReadMask(
  location: WireLocation,
  readMask: string
): Record<string, unknown> {
  const wanted = new Set(
    readMask
      .split(",")
      .map((field) => field.trim())
      .filter(Boolean)
  );
  return Object.fromEntries(
    Object.entries(location).filter(
      ([field]) => field === "name" || wanted.has(field)
    )
  );
}

function encodePageToken(offset: number): string {
  return Buffer.from(`offset:${offset}`).toString("base64url");
}

function decodePageToken(token: string): number | null {
  const match = /^offset:(\d{1,6})$/.exec(
    Buffer.from(token, "base64url").toString("utf8")
  );
  return match ? Number(match[1]) : null;
}

/**
 * Fields the replica accepts in an `updateMask`, mirroring what the client sends.
 * Real Google rejects `phoneNumbers.primaryPhone` on its own, so the replica does
 * too: only the whole `phoneNumbers` block can be patched.
 */
const PATCHABLE_MASKS = new Set([
  "profile.description",
  "websiteUri",
  "phoneNumbers",
  "categories",
  "serviceItems",
  // Opening hours (ADR 0042): the whole block is replaced.
  "regularHours",
]);

const FREE_FORM_KEYS = new Set(["category", "label"]);
const LABEL_KEYS = new Set(["displayName", "description", "languageCode"]);
const STRUCTURED_KEYS = new Set(["serviceTypeId", "description"]);

/**
 * Why Google would refuse this service list, or null. Mirrors what real Google
 * does so the real client runs against the same rules: strict field names (an
 * unknown name like `categoryId` is an error), exactly one of structured or
 * free-form per item, a known category on every free-form item, a label name,
 * and a 300-character structured description.
 */
function serviceListProblem(items: unknown): string | null {
  if (!Array.isArray(items)) return "serviceItems must be a list.";
  for (const item of items as Record<string, unknown>[]) {
    const keys = Object.keys(item).filter((k) => k !== "price");
    if (keys.length !== 1 || !["freeFormServiceItem", "structuredServiceItem"].includes(keys[0])) {
      return "Each service item needs exactly one of freeFormServiceItem or structuredServiceItem.";
    }
    if (keys[0] === "freeFormServiceItem") {
      const free = item.freeFormServiceItem as Record<string, unknown>;
      const unknownKey = Object.keys(free).find((k) => !FREE_FORM_KEYS.has(k));
      if (unknownKey) return `Unknown name "${unknownKey}" in freeFormServiceItem.`;
      if (!LOCAL_CATEGORY_CATALOG.some((c) => c.name === free.category)) {
        return "freeFormServiceItem.category is not a valid category.";
      }
      const label = free.label as Record<string, unknown> | undefined;
      const unknownLabelKey = Object.keys(label ?? {}).find((k) => !LABEL_KEYS.has(k));
      if (unknownLabelKey) return `Unknown name "${unknownLabelKey}" in label.`;
      if (typeof label?.displayName !== "string" || !label.displayName.trim()) {
        return "label.displayName is required.";
      }
    } else {
      const structured = item.structuredServiceItem as Record<string, unknown>;
      if (Object.keys(structured).some((k) => !STRUCTURED_KEYS.has(k))) {
        return "Unknown name in structuredServiceItem.";
      }
      if (typeof structured.serviceTypeId !== "string" || !structured.serviceTypeId) {
        return "structuredServiceItem.serviceTypeId is required.";
      }
      if (typeof structured.description === "string" && structured.description.length > 300) {
        return "structuredServiceItem.description is over 300 characters.";
      }
    }
  }
  return null;
}

/** Apply one allowed mask path from a PATCH body onto a location, as Google does. */
function applyMaskedField(
  location: WireLocation,
  mask: string,
  body: Record<string, unknown>
): WireLocation {
  const profile = body.profile as { description?: unknown } | undefined;
  const phones = body.phoneNumbers as
    | { primaryPhone?: unknown; additionalPhones?: unknown }
    | undefined;
  switch (mask) {
    case "profile.description":
      return typeof profile?.description === "string"
        ? { ...location, profile: { ...location.profile, description: profile.description } }
        : location;
    case "websiteUri":
      return typeof body.websiteUri === "string"
        ? { ...location, websiteUri: body.websiteUri }
        : location;
    case "regularHours":
      return body.regularHours && typeof body.regularHours === "object"
        ? { ...location, regularHours: body.regularHours as WireLocation["regularHours"] }
        : location;
    case "serviceItems":
      return Array.isArray(body.serviceItems)
        ? { ...location, serviceItems: body.serviceItems as WireLocation["serviceItems"] }
        : location;
    case "categories": {
      const block = body.categories as
        | {
            primaryCategory?: { name?: unknown };
            additionalCategories?: { name?: unknown }[];
          }
        | undefined;
      const named = (id: unknown) =>
        LOCAL_CATEGORY_CATALOG.find((c) => c.name === id);
      const primary = named(block?.primaryCategory?.name);
      if (!primary) return location;
      const additional = (block?.additionalCategories ?? []).flatMap((c) => {
        const found = named(c.name);
        return found ? [found] : [];
      });
      return {
        ...location,
        categories: { primaryCategory: primary, additionalCategories: additional },
      };
    }
    case "phoneNumbers": {
      // The whole block is replaced, as on Google: an omitted list clears it.
      if (!phones) return location;
      const additional = Array.isArray(phones.additionalPhones)
        ? phones.additionalPhones.filter((p): p is string => typeof p === "string")
        : [];
      return {
        ...location,
        phoneNumbers: {
          ...(typeof phones.primaryPhone === "string"
            ? { primaryPhone: phones.primaryPhone }
            : {}),
          ...(additional.length > 0 ? { additionalPhones: additional } : {}),
        },
      };
    }
    default:
      return location;
  }
}

/**
 * In-process stand-in for the Google endpoints onboarding reads
 * (`GET /v1/accounts`, `GET /v1/accounts/{id}/locations`) plus the profile
 * write (`PATCH /v1/locations/{id}?updateMask=...`). Writes change this
 * instance's own copy only, so tests can write then read back; nothing
 * persists across instances. It enforces what
 * Google enforces (bearer auth, a mandatory `readMask`, opaque page tokens,
 * `google.rpc.Status` errors), so the real REST client, schema validation and
 * mapper run unchanged against it. Anything else answers 404 like an unknown
 * path would.
 *
 * It exists so the whole import flow works offline and in CI before any
 * sandbox credential exists. It is test data only and is never offered in
 * production (see the provider factory).
 */
export function createLocalReplicaFetch(
  options: LocalReplicaOptions = {}
): typeof fetch {
  const maxPageSize = options.maxPageSize ?? 100;
  // Per-instance copy: a PATCH must never mutate the shipped fixtures.
  let locations: readonly WireLocation[] = options.locations ?? LOCAL_LOCATIONS;
  // Attribute routes (read, which ones are valid, masked update) live in their own module.
  const attributeRoutes = createAttributesRoutes(
    (name) => locations.some((location) => location.name === name),
    { json, error: rpcError }
  );

  return async (input, init) => {
    const url = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url
    );
    const headers = new Headers(init?.headers);

    if (headers.get("Authorization") !== `Bearer ${LOCAL_REPLICA_TOKEN}`) {
      return rpcError(
        401,
        "UNAUTHENTICATED",
        "Request had invalid authentication credentials."
      );
    }

    const attributeResponse = await attributeRoutes(url, init);
    if (attributeResponse) return attributeResponse;

    const patchTarget = /^\/v1\/(locations\/[\w-]+)$/.exec(url.pathname)?.[1];
    if (patchTarget) {
      if (init?.method === "GET") {
        const readMask = url.searchParams.get("readMask")?.trim();
        if (!readMask) {
          return rpcError(400, "INVALID_ARGUMENT", "Missing required field: readMask.");
        }
        const found = locations.find((location) => location.name === patchTarget);
        return found
          ? json(200, applyReadMask(found, readMask))
          : rpcError(404, "NOT_FOUND", "Requested entity was not found.");
      }
      if (init?.method !== "PATCH") {
        return rpcError(405, "METHOD_NOT_ALLOWED", "Only GET and PATCH are supported here.");
      }
      const mask = url.searchParams.get("updateMask")?.trim();
      if (!mask) {
        return rpcError(400, "INVALID_ARGUMENT", "Missing required field: updateMask.");
      }
      const fields = mask.split(",").map((field) => field.trim());
      if (fields.includes("phoneNumbers.primaryPhone")) {
        return rpcError(
          400,
          "INVALID_ARGUMENT",
          "primary or additional phone numbers cannot be updated independently."
        );
      }
      if (
        fields.includes("categories.primaryCategory") ||
        fields.includes("categories.additionalCategories")
      ) {
        return rpcError(
          400,
          "INVALID_ARGUMENT",
          "primary or additional categories cannot be updated independently."
        );
      }
      if (fields.some((field) => !PATCHABLE_MASKS.has(field))) {
        return rpcError(400, "INVALID_ARGUMENT", "Unsupported updateMask field.");
      }
      const target = locations.find((location) => location.name === patchTarget);
      if (!target) {
        return rpcError(404, "NOT_FOUND", "Requested entity was not found.");
      }
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(String(init.body ?? "")) as Record<string, unknown>;
      } catch {
        return rpcError(400, "INVALID_ARGUMENT", "Request body is not valid JSON.");
      }
      if (fields.includes("serviceItems")) {
        if (target.metadata?.canModifyServiceList === false) {
          return rpcError(
            400,
            "FAILED_PRECONDITION",
            "This location cannot modify its service list."
          );
        }
        const problem = serviceListProblem(body.serviceItems);
        if (problem) return rpcError(400, "INVALID_ARGUMENT", problem);
      }
      const updated = fields.reduce(
        (location, field) => applyMaskedField(location, field, body),
        target
      );
      locations = locations.map((location) =>
        location.name === patchTarget ? updated : location
      );
      return json(200, updated);
    }

    if (url.pathname === "/v1/categories") {
      const params = url.searchParams;
      if (!params.get("regionCode") || !params.get("languageCode") || !params.get("view")) {
        return rpcError(
          400,
          "INVALID_ARGUMENT",
          "regionCode, languageCode and view are required."
        );
      }
      const wanted = /^displayName=(.*)$/.exec(params.get("filter") ?? "")?.[1]
        ?.trim()
        .toLowerCase();
      const matches = LOCAL_CATEGORY_CATALOG.filter(
        (c) => !wanted || c.displayName.toLowerCase().includes(wanted)
      );
      return json(200, { categories: matches.slice(0, Number(params.get("pageSize")) || 20) });
    }

    if (url.pathname === "/v1/accounts") {
      return json(200, {
        accounts: [{ name: LOCAL_ACCOUNT_NAME, type: "PERSONAL" }],
      });
    }

    if (url.pathname === `/v1/${LOCAL_ACCOUNT_NAME}/locations`) {
      const readMask = url.searchParams.get("readMask")?.trim();
      if (!readMask) {
        return rpcError(400, "INVALID_ARGUMENT", "Missing required field: readMask.");
      }

      const requested = Number(url.searchParams.get("pageSize") ?? DEFAULT_PAGE_SIZE);
      const pageSize = Math.min(
        Number.isInteger(requested) && requested > 0 ? requested : DEFAULT_PAGE_SIZE,
        maxPageSize
      );

      const token = url.searchParams.get("pageToken");
      const offset = token ? decodePageToken(token) : 0;
      if (offset === null) {
        return rpcError(400, "INVALID_ARGUMENT", "Invalid page token.");
      }

      const page = locations.slice(offset, offset + pageSize);
      const next = offset + pageSize;
      return json(200, {
        locations: page.map((location) => applyReadMask(location, readMask)),
        ...(next < locations.length ? { nextPageToken: encodePageToken(next) } : {}),
      });
    }

    return rpcError(404, "NOT_FOUND", "Requested entity was not found.");
  };
}
