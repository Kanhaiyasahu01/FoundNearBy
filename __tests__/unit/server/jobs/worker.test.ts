import { memoryJobStore } from "@tests/helpers/memory-job-store";
import { runWorker } from "@/server/jobs/worker";

function waitFor(condition: () => boolean, timeoutMs = 1000): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (condition()) return resolve();
      if (Date.now() - started > timeoutMs) return reject(new Error("waitFor timed out"));
      setTimeout(tick, 5);
    };
    tick();
  });
}

describe("runWorker", () => {
  it("drains its lane, runs jobs concurrently, then stops cleanly on abort", async () => {
    const { store, jobs } = memoryJobStore(
      Array.from({ length: 4 }, (_, n) => ({ id: `j${n}`, type: "ok", runAt: new Date(n) }))
    );
    let running = 0;
    let peak = 0;
    const ok = async () => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running -= 1;
    };
    const controller = new AbortController();

    const worker = runWorker({
      store,
      handlers: { ok },
      lane: "quick",
      types: ["ok"],
      signal: controller.signal,
      pollMs: 5,
      concurrency: 2,
    });
    await waitFor(() => jobs.every((job) => job.status === "SUCCEEDED"));
    controller.abort();
    await worker;

    expect(peak).toBe(2);
  });

  it("does not run job types outside its lane", async () => {
    const { store, jobs } = memoryJobStore([{ id: "b", type: "build" }]);
    const build = jest.fn(async () => undefined);
    const controller = new AbortController();

    const worker = runWorker({
      store,
      handlers: { build },
      lane: "quick",
      types: ["ok"],
      signal: controller.signal,
      pollMs: 5,
      concurrency: 1,
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    controller.abort();
    await worker;

    expect(build).not.toHaveBeenCalled();
    expect(jobs[0].status).toBe("QUEUED");
  });

  it("finishes the job in flight before stopping", async () => {
    const { store, jobs } = memoryJobStore([{ id: "a", type: "slow" }]);
    const controller = new AbortController();
    const slow = async () => {
      controller.abort();
      await new Promise((resolve) => setTimeout(resolve, 30));
    };

    await runWorker({
      store,
      handlers: { slow },
      lane: "quick",
      types: ["slow"],
      signal: controller.signal,
      pollMs: 5,
      concurrency: 1,
    });

    expect(jobs[0].status).toBe("SUCCEEDED");
  });
});
