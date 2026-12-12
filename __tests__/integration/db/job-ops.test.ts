import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { prisma } from "@/lib/prisma";

// Real Postgres, fake dispatcher, so a manual retry can be checked without Redis.
const wake = jest.fn(async () => undefined);
jest.mock("@/server/jobs/dispatcher", () => ({ getJobDispatcher: () => ({ wake }) }));

const run = `jo_${Date.now().toString(36)}`;
const DAY = 24 * 60 * 60 * 1000;

describeWithTestDatabase("job operations (health, manual retry, retention)", () => {
  afterAll(async () => {
    await prisma.job.deleteMany({ where: { type: { startsWith: run } } });
    await prisma.$disconnect();
  });

  it("reports failed jobs and lets an admin retry one with a fresh attempt budget", async () => {
    const { getJobHealth, retryFailedJob } = await import("@/server/admin/job-health");
    const job = await prisma.job.create({
      data: {
        type: `${run}.failed`,
        payload: {},
        idempotencyKey: `${run}:failed`,
        status: "FAILED",
        attempts: 5,
        maxAttempts: 5,
        lastError: "GbpApiError",
      },
    });

    const health = await getJobHealth();
    const listed = health.failedJobs.find((row) => row.id === job.id);
    expect(listed).toMatchObject({ type: job.type, attempts: 5, lastError: "GbpApiError" });
    expect(health.failed).toBeGreaterThanOrEqual(1);

    wake.mockClear();
    expect(await retryFailedJob(job.id)).toBe(true);
    const row = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    // Attempts are kept (they fence stale workers); the limit moves instead.
    expect(row).toMatchObject({ status: "QUEUED", attempts: 5, maxAttempts: 8 });
    expect(wake).toHaveBeenCalledWith(expect.objectContaining({ id: job.id, type: job.type }));

    // A second click on a job that is no longer failed does nothing.
    expect(await retryFailedJob(job.id)).toBe(false);
  });

  it("sees stuck work and how long due jobs have waited", async () => {
    const { getJobHealth } = await import("@/server/admin/job-health");
    const now = new Date();
    await prisma.job.create({
      data: {
        type: `${run}.stuck`,
        payload: {},
        idempotencyKey: `${run}:stuck`,
        status: "RUNNING",
        lockedAt: new Date(now.getTime() - 10 * 60 * 1000),
      },
    });
    await prisma.job.create({
      data: {
        type: `${run}.waiting`,
        payload: {},
        idempotencyKey: `${run}:waiting`,
        runAt: new Date(now.getTime() - 5 * 60 * 1000),
      },
    });

    const health = await getJobHealth(now);
    expect(health.staleRunning).toBeGreaterThanOrEqual(1);
    expect(health.oldestDueSeconds).toBeGreaterThanOrEqual(300);
  });

  it("prunes only old finished jobs", async () => {
    const { pruneFinishedJobs } = await import("@/server/jobs/retention");
    const old = new Date(Date.now() - 45 * DAY);
    const make = (name: string, status: "SUCCEEDED" | "FAILED" | "QUEUED" | "RUNNING", runAt: Date) =>
      prisma.job.create({
        data: { type: `${run}.prune`, payload: {}, idempotencyKey: `${run}:${name}`, status, runAt },
      });
    await make("old-ok", "SUCCEEDED", old);
    await make("new-ok", "SUCCEEDED", new Date());
    await make("old-failed", "FAILED", old);
    await make("old-queued", "QUEUED", old);
    await make("old-running", "RUNNING", old);

    await pruneFinishedJobs();

    const left = await prisma.job.findMany({
      where: { type: `${run}.prune` },
      select: { idempotencyKey: true },
    });
    expect(left.map((row) => row.idempotencyKey).sort()).toEqual(
      [`${run}:new-ok`, `${run}:old-failed`, `${run}:old-queued`, `${run}:old-running`].sort()
    );
  });
});
