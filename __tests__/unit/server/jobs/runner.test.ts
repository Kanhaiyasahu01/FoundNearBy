import { memoryJobStore } from "@tests/helpers/memory-job-store";
import { backoffMs, runJobs } from "@/server/jobs/runner";
import { PermanentJobError, RetryJobError } from "@/server/jobs/types";

const NOW = new Date("2026-11-13T10:00:00Z");
const clock = () => NOW;

describe("backoffMs", () => {
  it("doubles from 30s and caps at one hour", () => {
    expect(backoffMs(1)).toBe(30_000);
    expect(backoffMs(2)).toBe(60_000);
    expect(backoffMs(3)).toBe(120_000);
    expect(backoffMs(20)).toBe(3_600_000);
  });
});

describe("runJobs", () => {
  it("runs due jobs and marks them succeeded", async () => {
    const { store, jobs } = memoryJobStore([{ id: "a", type: "ok" }]);
    const ran = jest.fn(async () => undefined);

    const summary = await runJobs(store, { ok: ran }, { now: clock });

    expect(summary).toMatchObject({ processed: 1, succeeded: 1 });
    expect(jobs[0].status).toBe("SUCCEEDED");
    expect(ran).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ attempt: 1, maxAttempts: 3, signal: expect.any(AbortSignal) })
    );
  });

  it("does not run a job before its time", async () => {
    const { store } = memoryJobStore([
      { id: "later", type: "ok", runAt: new Date(NOW.getTime() + 1000) },
    ]);
    const ran = jest.fn();
    await runJobs(store, { ok: ran }, { now: clock });
    expect(ran).not.toHaveBeenCalled();
  });

  it("re-queues a failing job with exponential backoff and no leaked detail", async () => {
    const { store, jobs } = memoryJobStore([{ id: "a", type: "flaky" }]);
    const flaky = async () => {
      throw new Error("connection string postgres://user:secret@host");
    };

    const summary = await runJobs(store, { flaky }, { now: clock, limit: 1 });

    expect(summary.retried).toBe(1);
    expect(jobs[0].status).toBe("QUEUED");
    expect(jobs[0].runAt.getTime()).toBe(NOW.getTime() + 30_000);
    expect(jobs[0].lastError).toBe("Error");
    expect(jobs[0].lastError).not.toContain("secret");
  });

  it("honours a handler's own retry delay", async () => {
    const { store, jobs } = memoryJobStore([{ id: "a", type: "later" }]);
    const later = async () => {
      throw new RetryJobError("not yet", 600_000);
    };
    await runJobs(store, { later }, { now: clock, limit: 1 });
    expect(jobs[0].runAt.getTime()).toBe(NOW.getTime() + 600_000);
    expect(jobs[0].lastError).toBe("not yet");
  });

  it("dead-letters a job once its attempts are spent", async () => {
    const { store, jobs } = memoryJobStore([{ id: "a", type: "bad", attempts: 2, maxAttempts: 3 }]);
    const bad = async () => {
      throw new Error("still broken");
    };
    const summary = await runJobs(store, { bad }, { now: clock });
    expect(summary.failed).toBe(1);
    expect(jobs[0].status).toBe("FAILED");
  });

  it("never retries a permanent failure or an unknown job type", async () => {
    const { store, jobs } = memoryJobStore([
      { id: "p", type: "perm" },
      { id: "u", type: "mystery" },
    ]);
    const perm = async () => {
      throw new PermanentJobError("bad payload");
    };
    const summary = await runJobs(store, { perm }, { now: clock });
    expect(summary.failed).toBe(2);
    expect(jobs.map((j) => j.status)).toEqual(["FAILED", "FAILED"]);
    expect(jobs[1].lastError).toContain("mystery");
  });

  it("keeps going after one job fails and respects the per-run limit", async () => {
    const { store, jobs } = memoryJobStore([
      { id: "1", type: "bad", runAt: new Date(1) },
      { id: "2", type: "ok", runAt: new Date(2) },
      { id: "3", type: "ok", runAt: new Date(3) },
    ]);
    const handlers = {
      bad: async () => {
        throw new Error("x");
      },
      ok: async () => undefined,
    };
    const summary = await runJobs(store, handlers, { now: clock, limit: 2 });
    expect(summary.processed).toBe(2);
    expect(jobs.map((j) => j.status)).toEqual(["QUEUED", "SUCCEEDED", "QUEUED"]);
  });

  it("only claims the job types it is asked for (a lane)", async () => {
    const { store, jobs } = memoryJobStore([
      { id: "slow", type: "build", runAt: new Date(1) },
      { id: "fast", type: "ok", runAt: new Date(2) },
    ]);
    const handlers = { build: jest.fn(async () => undefined), ok: jest.fn(async () => undefined) };

    await runJobs(store, handlers, { now: clock, types: ["ok"] });

    expect(handlers.build).not.toHaveBeenCalled();
    expect(jobs.map((j) => j.status)).toEqual(["QUEUED", "SUCCEEDED"]);
  });

  it("claims nothing for a lane with no job types", async () => {
    const { store } = memoryJobStore([{ id: "a", type: "ok" }]);
    const summary = await runJobs(store, { ok: jest.fn() }, { now: clock, types: [] });
    expect(summary.processed).toBe(0);
  });

  it("keeps a long job's lock fresh while it runs", async () => {
    const { store, jobs, heartbeats } = memoryJobStore([{ id: "long", type: "slow" }]);
    const slow = () => new Promise<void>((resolve) => setTimeout(resolve, 60));

    await runJobs(store, { slow }, { now: clock, heartbeatMs: 10 });

    expect(jobs[0].status).toBe("SUCCEEDED");
    expect(heartbeats.length).toBeGreaterThanOrEqual(2);
    expect(heartbeats.every((id) => id === "long")).toBe(true);
  });

  it("aborts a job that exceeds its timeout and retries it", async () => {
    const { store, jobs } = memoryJobStore([{ id: "stuck", type: "hang" }]);
    let aborted = false;
    const hang = (_payload: unknown, context: { signal: AbortSignal }) =>
      new Promise<void>((resolve) => {
        context.signal.addEventListener("abort", () => {
          aborted = true;
          resolve();
        });
      });

    const summary = await runJobs(store, { hang }, { now: clock, timeoutMs: 20 });

    expect(aborted).toBe(true);
    expect(summary.retried).toBe(1);
    expect(jobs[0].status).toBe("QUEUED");
    expect(jobs[0].lastError).toBe("Job timed out");
  });

  it("stops and records nothing when another worker took the job over", async () => {
    const { store, jobs } = memoryJobStore([{ id: "a", type: "slow" }]);
    let aborted = false;
    const slow = (_payload: unknown, context: { signal: AbortSignal }) =>
      new Promise<void>((resolve) => {
        context.signal.addEventListener("abort", () => {
          aborted = true;
          resolve();
        });
        // Another worker re-claims the job while this one is still running.
        jobs[0].attempts += 1;
      });

    const summary = await runJobs(store, { slow }, { now: clock, heartbeatMs: 10 });

    expect(aborted).toBe(true);
    expect(summary).toMatchObject({ leaseLost: 1, succeeded: 0, retried: 0, failed: 0 });
    expect(jobs[0].status).toBe("RUNNING"); // the new owner's state, untouched
    expect(jobs[0].lastError).toBeNull();
  });

  it("does not count a finished job as succeeded when its lease was already gone", async () => {
    const { store, jobs } = memoryJobStore([{ id: "a", type: "quick" }]);
    const quick = async () => {
      jobs[0].attempts += 1; // re-claimed just before we finish
    };
    const summary = await runJobs(store, { quick }, { now: clock });
    expect(summary).toMatchObject({ leaseLost: 1, succeeded: 0 });
    expect(jobs[0].status).toBe("RUNNING");
  });

  it("does not record a failure over a job it no longer owns", async () => {
    const { store, jobs } = memoryJobStore([{ id: "a", type: "bad" }]);
    const bad = async () => {
      jobs[0].attempts += 1;
      throw new Error("boom");
    };
    const summary = await runJobs(store, { bad }, { now: clock });
    expect(summary).toMatchObject({ leaseLost: 1, retried: 0, failed: 0 });
    expect(jobs[0].lastError).toBeNull();
  });
});
