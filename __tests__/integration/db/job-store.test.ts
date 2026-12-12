import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { prisma } from "@/lib/prisma";
import { enqueueJob, enqueueJobIn, prismaJobStore, wakeJob } from "@/server/jobs/store";
import { JobKeyConflictError } from "@/server/jobs/types";

// Real Postgres, fake dispatcher: the row must be committed and the wake-up sent after it.
const wake = jest.fn(async () => undefined);
jest.mock("@/server/jobs/dispatcher", () => ({ getJobDispatcher: () => ({ wake }) }));

const run = `js_${Date.now().toString(36)}`;
const keys: string[] = [];

async function seed(type: string, extra: { lockedAt?: Date; status?: "QUEUED" | "RUNNING" } = {}) {
  const idempotencyKey = `${run}:${type}:${keys.length}`;
  keys.push(idempotencyKey);
  return prisma.job.create({
    data: { type, payload: {}, idempotencyKey, runAt: new Date(0), ...extra },
  });
}

describeWithTestDatabase("prismaJobStore lanes and heartbeat", () => {
  afterAll(async () => {
    await prisma.job.deleteMany({ where: { idempotencyKey: { in: keys } } });
    await prisma.$disconnect();
  });

  it("wakes a worker once the job is committed, and again for a retry", async () => {
    wake.mockClear();
    const key = `${run}:wake`;
    keys.push(key);
    const type = `${run}.wake`;

    await enqueueJob({ type, payload: {}, idempotencyKey: key });
    const row = await prisma.job.findUniqueOrThrow({ where: { idempotencyKey: key } });
    expect(row.status).toBe("QUEUED");
    expect(wake).toHaveBeenCalledWith(expect.objectContaining({ id: row.id, type, attempts: 0 }));

    const claimed = await prismaJobStore.claimNext(new Date(), [type]);
    await prismaJobStore.markRetry(claimed!.id, claimed!.attempts, "busy", new Date(Date.now() + 30_000));
    expect(wake).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: row.id, attempts: 1, runAt: expect.any(Date) })
    );
  });

  it("commits a job together with the caller's transaction, and wakes only after commit", async () => {
    wake.mockClear();
    const type = `${run}.tx`;
    const rolledBack = `${run}:tx-rollback`;
    const committed = `${run}:tx-commit`;
    keys.push(rolledBack, committed);

    // A failure after the job was inserted must take the job back with it.
    await expect(
      prisma.$transaction(async (tx) => {
        await enqueueJobIn(tx, { type, payload: {}, idempotencyKey: rolledBack });
        throw new Error("business write failed");
      })
    ).rejects.toThrow("business write failed");
    expect(await prisma.job.count({ where: { idempotencyKey: rolledBack } })).toBe(0);

    const queued = await prisma.$transaction((tx) =>
      enqueueJobIn(tx, { type, payload: {}, idempotencyKey: committed })
    );
    expect(await prisma.job.count({ where: { idempotencyKey: committed } })).toBe(1);
    expect(wake).not.toHaveBeenCalled(); // inserting never wakes; the caller does, post-commit

    await wakeJob(queued);
    expect(wake).toHaveBeenCalledWith(expect.objectContaining({ id: queued.id, type }));
  });

  it("does not wake anyone for a duplicate of a job that already finished", async () => {
    const key = `${run}:finished`;
    keys.push(key);
    await enqueueJob({ type: `${run}.fin`, payload: {}, idempotencyKey: key });
    const row = await prisma.job.findUniqueOrThrow({ where: { idempotencyKey: key } });
    const claimed = await prismaJobStore.claimNext(new Date(), [`${run}.fin`]);
    await prismaJobStore.markSucceeded(row.id, claimed!.attempts);

    wake.mockClear();
    await enqueueJob({ type: `${run}.fin`, payload: {}, idempotencyKey: key });
    expect(wake).not.toHaveBeenCalled();
  });

  it("claims only the requested types and nothing for an empty lane", async () => {
    const quickType = `${run}.quick`;
    const heavyType = `${run}.heavy`;
    const heavy = await seed(heavyType);
    const quick = await seed(quickType);

    expect(await prismaJobStore.claimNext(new Date(), [])).toBeNull();

    const claimed = await prismaJobStore.claimNext(new Date(), [quickType]);
    expect(claimed?.id).toBe(quick.id);
    expect(await prismaJobStore.claimNext(new Date(), [quickType])).toBeNull();

    const other = await prismaJobStore.claimNext(new Date(), [heavyType]);
    expect(other?.id).toBe(heavy.id);
  });

  it("a heartbeat keeps a long job from being re-claimed as stale", async () => {
    const type = `${run}.long`;
    const job = await seed(type);
    const start = new Date();
    await prismaJobStore.claimNext(start, [type]);

    const sixMinutesLater = new Date(start.getTime() + 6 * 60 * 1000);
    await prismaJobStore.extendLock(job.id, 1, new Date(start.getTime() + 5 * 60 * 1000));
    // Without the beat the 5-minute lock would be stale by now.
    expect(await prismaJobStore.claimNext(sixMinutesLater, [type])).toBeNull();

    const tenMinutesLater = new Date(start.getTime() + 11 * 60 * 1000);
    expect((await prismaJobStore.claimNext(tenMinutesLater, [type]))?.id).toBe(job.id);
  });

  it("does not resurrect a finished job with a late heartbeat", async () => {
    const type = `${run}.done`;
    const job = await seed(type);
    const claimed = await prismaJobStore.claimNext(new Date(), [type]);
    await prismaJobStore.markSucceeded(job.id, claimed!.attempts);
    expect(await prismaJobStore.extendLock(job.id, claimed!.attempts, new Date())).toBe(false);
    const row = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(row.status).toBe("SUCCEEDED");
    expect(row.lockedAt).toBeNull();
  });

  describe("fencing", () => {
    /** Worker A claims, goes quiet, and worker B re-claims the stale lock. */
    async function reclaimedByAnotherWorker(type: string) {
      const job = await seed(type);
      const start = new Date();
      const a = await prismaJobStore.claimNext(start, [type]);
      const b = await prismaJobStore.claimNext(new Date(start.getTime() + 6 * 60 * 1000), [type]);
      expect(a?.id).toBe(job.id);
      expect(b?.id).toBe(job.id);
      return { job, a: a!, b: b! };
    }

    it("hands every claim a new generation", async () => {
      const { a, b } = await reclaimedByAnotherWorker(`${run}.gen`);
      expect(b.attempts).toBe(a.attempts + 1);
    });

    it("refuses every write from a worker that lost the job", async () => {
      const { job, a, b } = await reclaimedByAnotherWorker(`${run}.stale`);

      expect(await prismaJobStore.extendLock(job.id, a.attempts, new Date())).toBe(false);
      expect(await prismaJobStore.markSucceeded(job.id, a.attempts)).toBe(false);
      expect(await prismaJobStore.markFailed(job.id, a.attempts, "late")).toBe(false);
      expect(await prismaJobStore.markRetry(job.id, a.attempts, "late", new Date())).toBe(false);

      const untouched = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
      expect(untouched.status).toBe("RUNNING");
      expect(untouched.lastError).toBeNull();

      // The current owner still can.
      expect(await prismaJobStore.markSucceeded(job.id, b.attempts)).toBe(true);
    });

    it("does not let a late retry from the old worker undo the new owner's result", async () => {
      const { job, a, b } = await reclaimedByAnotherWorker(`${run}.late`);
      await prismaJobStore.markSucceeded(job.id, b.attempts);

      wake.mockClear();
      expect(await prismaJobStore.markRetry(job.id, a.attempts, "late", new Date())).toBe(false);
      expect(wake).not.toHaveBeenCalled();
      const row = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
      expect(row.status).toBe("SUCCEEDED");
    });
  });

  describe("idempotency keys", () => {
    it("returns the same job for the same key, whatever the payload key order", async () => {
      const key = `${run}:same`;
      keys.push(key);
      const type = `${run}.same`;
      const first = await prisma.$transaction((tx) =>
        enqueueJobIn(tx, { type, payload: { a: 1, b: { x: 1, y: 2 } }, idempotencyKey: key })
      );
      const again = await prisma.$transaction((tx) =>
        enqueueJobIn(tx, { type, payload: { b: { y: 2, x: 1 }, a: 1 }, idempotencyKey: key })
      );
      expect(again.id).toBe(first.id);
    });

    it("refuses a key reused for a different type or payload, and rolls the caller back", async () => {
      const key = `${run}:conflict`;
      keys.push(key);
      const type = `${run}.conflict`;
      await enqueueJob({ type, payload: { actionId: "one" }, idempotencyKey: key });

      await expect(
        enqueueJob({ type, payload: { actionId: "two" }, idempotencyKey: key })
      ).rejects.toThrow(JobKeyConflictError);
      await expect(
        enqueueJob({ type: `${type}.other`, payload: { actionId: "one" }, idempotencyKey: key })
      ).rejects.toThrow(JobKeyConflictError);

      const marker = `${run}:conflict-tx`;
      keys.push(marker);
      await expect(
        prisma.$transaction(async (tx) => {
          await enqueueJobIn(tx, { type, payload: {}, idempotencyKey: marker });
          await enqueueJobIn(tx, { type, payload: { actionId: "two" }, idempotencyKey: key });
        })
      ).rejects.toThrow(JobKeyConflictError);
      expect(await prisma.job.count({ where: { idempotencyKey: marker } })).toBe(0);
    });
  });
});
