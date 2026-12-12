import { randomBytes } from "node:crypto";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { LOCAL_LOCATIONS } from "@tests/helpers/google-api-fake/fixtures";
import { createLocalReplicaFetch, LOCAL_REPLICA_TOKEN } from "@tests/helpers/google-api-fake/replica";
import { proposeFromCopy } from "@tests/helpers/propose-from-copy";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import {
  readSandboxOAuthConfig,
  SANDBOX_OAUTH_IDENTITY,
} from "@/server/channels/gbp/sandbox/oauth-config";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type { JobContext } from "@/server/jobs/types";

// The provider the jobs resolve is chosen per test; everything else is real
// (jobs, state machine, Prisma, REST client, replica).
let activeProvider: GbpProvider | null = null;
jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => activeProvider,
}));

const backend = readSandboxOAuthConfig({
  GBP_SANDBOX_OAUTH_CLIENT_ID: "client-1",
  GBP_SANDBOX_OAUTH_CLIENT_SECRET: "super-secret",
  GBP_SANDBOX_OAUTH_REDIRECT_URI: "http://localhost:3000/api/gbp/oauth/callback",
  GBP_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
})!;

/** What the runner hands a handler; the abort signal never fires in these tests. */
function jobContext(attempt: number, maxAttempts: number): JobContext {
  return { attempt, maxAttempts, signal: new AbortController().signal };
}

const run = `af_${Date.now().toString(36)}`;
const LISTING_COUNT = 12;
const listingName = (n: number) => `locations/${run}_${n}`;
// One listing per seeded business: the database allows a listing in only one workspace.
const CLONED_LISTINGS = Array.from({ length: LISTING_COUNT }, (_, n) => ({
  ...LOCAL_LOCATIONS[0],
  name: listingName(n),
}));

type Behaviour = "normal" | "busy" | "ignores-writes";

/** Sandbox-identity provider over the in-process replica, with scripted write behaviour. */
function makeProvider(
  options: {
    connected?: boolean;
    behaviour?: Behaviour;
    /** Share one replica between providers to model "the same Google listing". */
    replica?: typeof fetch;
  } = {}
) {
  const replica = options.replica ?? createLocalReplicaFetch({ locations: CLONED_LISTINGS });
  const behaviour = options.behaviour ?? "normal";
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (`${url.origin}${url.pathname}` === backend.tokenUrl) {
      return new Response(JSON.stringify({ access_token: "access-1" }), { status: 200 });
    }
    if (init?.method === "PATCH") {
      if (behaviour === "busy") return new Response("{}", { status: 503 });
      // Accepts the write but never shows it: Google "has not caught up".
      if (behaviour === "ignores-writes") {
        return new Response(JSON.stringify({ name: url.pathname.replace("/v1/", "") }), {
          status: 200,
        });
      }
    }
    return replica(input, {
      ...init,
      headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` },
    });
  };
  return new OAuthGbpProvider(SANDBOX_OAUTH_IDENTITY, {
    backend,
    store: memoryTokenStore(options.connected === false ? undefined : "refresh-1"),
    fetchImpl,
  });
}

describeWithTestDatabase("GBP approval flow (real database, sandbox-shaped backend)", () => {
  let seq = 0;
  const orgIds: string[] = [];
  const jobKeys: string[] = [];
  const jobTypes: string[] = [];
  const ctx = jobContext(1, 4);

  /** A business whose profile differs from the replica's "Sharma Hair Studio" listing. */
  async function seedBusiness(label: string) {
    const resource = listingName(seq);
    seq += 1;
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
            description: "Our brand new description",
            website: "https://sharmahairstudio.example",
            locations: {
              create: {
                city: "Pune",
                isPrimary: true,
                phone: "+919000000000",
                channels: {
                  create: {
                    channel: "GOOGLE_BUSINESS_PROFILE",
                    status: "CONNECTED",
                    source: "IMPORTED",
                    externalId: `sandbox:${resource}`,
                  },
                },
              },
            },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return { organizationId: org.id, businessId: org.businesses[0].id, resource };
  }

  // After ADR 0031 detect refreshes the copy from Google instead of proposing pushes, so the
  // "make Google match your profile" proposal under test is created from the copy directly.
  async function detect(businessId: string) {
    await proposeFromCopy(businessId);
  }

  async function approve(businessId: string, field: string) {
    const { prisma } = await import("@/lib/prisma");
    const { transitionAction } = await import("@/server/actions/store");
    const action = await prisma.action.findFirstOrThrow({
      where: { businessId, status: "AWAITING_APPROVAL", recommendation: { key: `gbp.sync.${field}` } },
      select: { id: true, payload: true },
    });
    const payload = action.payload as { field: "phone" | "description" | "website"; value: string };
    await transitionAction(action.id, "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { field: payload.field, value: payload.value },
      approvedAt: new Date(),
    });
    return action.id;
  }

  async function statusOf(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findUniqueOrThrow({
      where: { id: actionId },
      select: { status: true, lastError: true, attempts: true, submittedAt: true, verifiedAt: true },
    });
  }

  // The failure paths log by design; keep the test output readable.
  beforeAll(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.job.deleteMany({
      where: { OR: [{ idempotencyKey: { in: jobKeys } }, { type: { in: jobTypes } }] },
    });
    await prisma.$disconnect();
  });

  it("detects differences once, however often it runs, and scopes them to the tenant", async () => {
    const { listActions, getAction } = await import("@/server/actions/store");
    const mine = await seedBusiness("detect");
    const other = await seedBusiness("other");
    activeProvider = makeProvider();

    await detect(mine.businessId);
    await detect(mine.businessId);

    const actions = await listActions(mine.businessId);
    expect(actions.map((a) => a.field).sort()).toEqual(["description", "phone"]);
    expect(actions.every((a) => a.status === "AWAITING_APPROVAL")).toBe(true);
    expect(actions.every((a) => a.isTestData)).toBe(true);

    // Another workspace has its own actions and cannot see or open these.
    await detect(other.businessId);
    const theirs = await listActions(other.businessId);
    expect(theirs).toHaveLength(2);
    expect(theirs.map((a) => a.id)).not.toEqual(expect.arrayContaining(actions.map((a) => a.id)));
    expect(await getAction(other.businessId, actions[0].id)).toBeNull();
  });

  it("sends only the approved value, confirms by reading back, and then stops proposing it", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { businessId, resource } = await seedBusiness("happy");
    const provider = makeProvider();
    activeProvider = provider;
    await detect(businessId);

    const actionId = await approve(businessId, "phone");
    await handleGbpApply({ actionId }, ctx);

    const done = await statusOf(actionId);
    expect(done.status).toBe("VERIFIED");
    expect(done.submittedAt).not.toBeNull();
    expect(done.verifiedAt).not.toBeNull();

    const listing = (await provider.listLocations({ organizationId: "x" })).find(
      (l) => l.resourceName === resource
    );
    expect(listing?.primaryPhone).toBe("+919000000000");
    // The description was never approved, so it was never touched.
    expect(listing?.description).not.toBe("Our brand new description");

    const recommendation = await prisma.recommendation.findUniqueOrThrow({
      where: { businessId_key: { businessId, key: "gbp.sync.phone" } },
      select: { status: true },
    });
    expect(recommendation.status).toBe("RESOLVED");

    // A duplicate delivery of the same job does nothing, and queues no second verify job.
    await handleGbpApply({ actionId }, ctx);
    expect((await statusOf(actionId)).attempts).toBe(1);
    jobKeys.push(`gbp.verify:${actionId}:1`);
    expect(
      await prisma.job.count({ where: { idempotencyKey: { startsWith: `gbp.verify:${actionId}` } } })
    ).toBe(1);
  });

  it("never runs an action the owner has not approved", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { businessId } = await seedBusiness("unapproved");
    activeProvider = makeProvider();
    await detect(businessId);

    const pending = await prisma.action.findFirstOrThrow({
      where: { businessId, status: "AWAITING_APPROVAL" },
      select: { id: true },
    });
    await handleGbpApply({ actionId: pending.id }, ctx);

    expect((await statusOf(pending.id)).status).toBe("AWAITING_APPROVAL");
  });

  it("fails honestly when Google is not connected, without writing", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { businessId } = await seedBusiness("disconnected");
    activeProvider = makeProvider();
    await detect(businessId);
    const actionId = await approve(businessId, "phone");

    activeProvider = makeProvider({ connected: false });
    await handleGbpApply({ actionId }, ctx);

    const result = await statusOf(actionId);
    expect(result.status).toBe("FAILED");
    expect(result.lastError).toContain("not connected");
  });

  it("re-queues on a busy Google and gives up after the last attempt", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { businessId } = await seedBusiness("busy");
    activeProvider = makeProvider();
    await detect(businessId);
    const actionId = await approve(businessId, "phone");

    activeProvider = makeProvider({ behaviour: "busy" });
    await expect(handleGbpApply({ actionId }, jobContext(1, 2))).rejects.toThrow();
    expect((await statusOf(actionId)).status).toBe("APPROVED");

    await handleGbpApply({ actionId }, jobContext(2, 2));
    expect((await statusOf(actionId)).status).toBe("FAILED");
  });

  it("stays SUBMITTED (never VERIFIED) until Google actually shows the change", async () => {
    const { handleGbpApply, handleGbpVerify } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { RetryJobError } = await import("@/server/jobs/types");
    const { businessId, resource } = await seedBusiness("lagging");
    const google = createLocalReplicaFetch({ locations: CLONED_LISTINGS });
    activeProvider = makeProvider({ replica: google });
    await detect(businessId);
    const actionId = await approve(businessId, "phone");

    activeProvider = makeProvider({ replica: google, behaviour: "ignores-writes" });
    await handleGbpApply({ actionId }, ctx);

    expect((await statusOf(actionId)).status).toBe("SUBMITTED");
    const verifyKey = `gbp.verify:${actionId}:1`;
    jobKeys.push(verifyKey);
    const verifyJob = await prisma.job.findUnique({
      where: { idempotencyKey: verifyKey },
      select: { status: true, runAt: true },
    });
    expect(verifyJob?.status).toBe("QUEUED");
    expect(verifyJob!.runAt.getTime()).toBeGreaterThan(Date.now());

    await expect(handleGbpVerify({ actionId }, jobContext(1, 4))).rejects.toBeInstanceOf(
      RetryJobError
    );
    expect((await statusOf(actionId)).status).toBe("SUBMITTED");

    // Out of attempts: still honest, with a note instead of a false VERIFIED.
    await handleGbpVerify({ actionId }, jobContext(4, 4));
    const final = await statusOf(actionId);
    expect(final.status).toBe("SUBMITTED");
    expect(final.lastError).toContain("not shown");

    // Once Google catches up (same listing, now showing the value), the next check verifies it.
    activeProvider = makeProvider({ replica: google });
    await activeProvider.updateLocation({ organizationId: "x" }, resource, {
      primaryPhone: "+919000000000",
    });
    await handleGbpVerify({ actionId }, jobContext(1, 4));
    expect((await statusOf(actionId)).status).toBe("VERIFIED");
  });

  it("always leaves a delayed verify job behind a SUBMITTED action, even when the first read-back confirms", async () => {
    const { handleGbpApply, handleGbpVerify } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { businessId } = await seedBusiness("verify-job");
    activeProvider = makeProvider();
    await detect(businessId);
    const actionId = await approve(businessId, "phone");

    await handleGbpApply({ actionId }, ctx);
    expect((await statusOf(actionId)).status).toBe("VERIFIED");

    // The job was committed with the SUBMITTED transition, so nothing depends on a later step.
    const key = `gbp.verify:${actionId}:1`;
    jobKeys.push(key);
    const job = await prisma.job.findUniqueOrThrow({ where: { idempotencyKey: key } });
    expect(job.status).toBe("QUEUED");
    expect(job.runAt.getTime()).toBeGreaterThan(Date.now());

    // When it eventually runs it finds nothing to do and does not disturb the result.
    await handleGbpVerify({ actionId }, jobContext(1, 4));
    expect((await statusOf(actionId)).status).toBe("VERIFIED");
  });

  it("gives a re-sent change its own verify job instead of reusing a finished one", async () => {
    const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
    const { prisma } = await import("@/lib/prisma");
    const { transitionAction } = await import("@/server/actions/store");
    const { businessId } = await seedBusiness("resend");
    activeProvider = makeProvider({ behaviour: "ignores-writes" });
    await detect(businessId);
    const actionId = await approve(businessId, "phone");

    await handleGbpApply({ actionId }, ctx);
    expect((await statusOf(actionId)).status).toBe("SUBMITTED");

    // The first verify job runs to completion; later the owner re-sends the change.
    const first = `gbp.verify:${actionId}:1`;
    const second = `gbp.verify:${actionId}:2`;
    jobKeys.push(first, second);
    await prisma.job.update({ where: { idempotencyKey: first }, data: { status: "SUCCEEDED" } });
    await transitionAction(actionId, "SUBMITTED", "FAILED", { lastError: "retry me" });
    await transitionAction(actionId, "FAILED", "APPROVED", { lastError: null });
    await handleGbpApply({ actionId }, ctx);

    expect((await statusOf(actionId)).status).toBe("SUBMITTED");
    const resent = await prisma.job.findUniqueOrThrow({ where: { idempotencyKey: second } });
    expect(resent.status).toBe("QUEUED");
  });

  it("queues each job once and lets concurrent workers share the queue without doubling work", async () => {
    const { enqueueJob, prismaJobStore } = await import("@/server/jobs/store");
    const { runJobs } = await import("@/server/jobs/runner");
    const { prisma } = await import("@/lib/prisma");
    const type = `test.${run}`;
    jobTypes.push(type);

    for (let i = 0; i < 6; i += 1) {
      // The duplicate enqueue of each key must be a no-op.
      await enqueueJob({ type, payload: { n: i }, idempotencyKey: `${type}:${i}` });
      await enqueueJob({ type, payload: { n: i }, idempotencyKey: `${type}:${i}` });
    }
    expect(await prisma.job.count({ where: { type } })).toBe(6);

    const seen: number[] = [];
    const handlers = {
      [type]: async (payload: unknown) => {
        seen.push((payload as { n: number }).n);
      },
    };
    // Other tests' leftovers may also be due; only this run's type is counted.
    await Promise.all([
      runJobs(prismaJobStore, handlers, { limit: 50 }),
      runJobs(prismaJobStore, handlers, { limit: 50 }),
    ]);

    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(await prisma.job.count({ where: { type, status: "SUCCEEDED" } })).toBe(6);
  });

  describe("write order for one field", () => {
    /** A second approved change to the same field, approved after `earlier`. */
    async function approveNewerChange(earlierId: string, value: string) {
      const { prisma } = await import("@/lib/prisma");
      const earlier = await prisma.action.findUniqueOrThrow({ where: { id: earlierId } });
      const created = await prisma.action.create({
        data: {
          businessId: earlier.businessId,
          recommendationId: earlier.recommendationId,
          type: earlier.type,
          channel: earlier.channel,
          externalRef: earlier.externalRef,
          idempotencyKey: `${run}:newer:${earlierId}`,
          status: "APPROVED",
          payload: earlier.payload ?? {},
          approvedPayload: { field: "phone", value },
          approvedAt: new Date(Date.now() + 1000),
        },
        select: { id: true },
      });
      return created.id;
    }

    it("never sends a change that a newer approval replaced, so an old value cannot win", async () => {
      const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
      const { businessId, resource } = await seedBusiness("superseded");
      const provider = makeProvider();
      activeProvider = provider;
      await detect(businessId);
      const olderId = await approve(businessId, "phone");
      const newerId = await approveNewerChange(olderId, "+919111111111");

      // The newer job happens to run first, then the older job arrives late.
      await handleGbpApply({ actionId: newerId }, ctx);
      await handleGbpApply({ actionId: olderId }, ctx);

      expect((await statusOf(newerId)).status).toBe("VERIFIED");
      const older = await statusOf(olderId);
      expect(older.status).toBe("DISMISSED");
      expect(older.lastError).toContain("newer approved change");
      const listing = (await provider.listLocations({ organizationId: "x" })).find(
        (l) => l.resourceName === resource
      );
      expect(listing?.primaryPhone).toBe("+919111111111");
    });

    it("waits for an earlier change that is still being sent, then sends in order", async () => {
      const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
      const { prisma } = await import("@/lib/prisma");
      const { businessId } = await seedBusiness("ordered");
      activeProvider = makeProvider();
      await detect(businessId);
      const olderId = await approve(businessId, "phone");
      const newerId = await approveNewerChange(olderId, "+919222222222");
      // The older change is mid-send on another worker.
      await prisma.action.update({ where: { id: olderId }, data: { status: "RUNNING" } });

      await expect(handleGbpApply({ actionId: newerId }, jobContext(1, 4))).rejects.toThrow(
        "Waiting for an earlier change"
      );
      expect((await statusOf(newerId)).status).toBe("APPROVED");

      // After the last attempt it fails honestly instead of waiting forever.
      await handleGbpApply({ actionId: newerId }, jobContext(4, 4));
      const spent = await statusOf(newerId);
      expect(spent.status).toBe("FAILED");
      expect(spent.lastError).toContain("earlier change");

      // Once the earlier change is done, the owner's retry goes through.
      await prisma.action.update({ where: { id: olderId }, data: { status: "SUBMITTED" } });
      await prisma.action.update({ where: { id: newerId }, data: { status: "APPROVED" } });
      await handleGbpApply({ actionId: newerId }, ctx);
      expect((await statusOf(newerId)).status).toBe("VERIFIED");
    });

    it("does not make independent fields wait for each other", async () => {
      const { handleGbpApply } = await import("@/server/actions/gbp-jobs");
      const { prisma } = await import("@/lib/prisma");
      const { businessId } = await seedBusiness("independent");
      activeProvider = makeProvider();
      await detect(businessId);
      const descriptionId = await approve(businessId, "description");
      await prisma.action.update({ where: { id: descriptionId }, data: { status: "RUNNING" } });

      const phoneId = await approve(businessId, "phone");
      await handleGbpApply({ actionId: phoneId }, ctx);

      expect((await statusOf(phoneId)).status).toBe("VERIFIED");
    });
  });
});
