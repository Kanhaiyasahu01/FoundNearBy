import {
  LOCAL_ACCOUNT_NAME,
  LOCAL_LOCATIONS,
} from "@/server/channels/gbp/local/fixtures";
import type { WireLocation } from "@/server/channels/gbp/wire/schemas";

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
const PATCHABLE_MASKS = new Set(["profile.description", "websiteUri", "phoneNumbers"]);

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
      const updated = fields.reduce(
        (location, field) => applyMaskedField(location, field, body),
        target
      );
      locations = locations.map((location) =>
        location.name === patchTarget ? updated : location
      );
      return json(200, updated);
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
