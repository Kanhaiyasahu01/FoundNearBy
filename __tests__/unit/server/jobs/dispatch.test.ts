import { createBullDispatcher, laneQueueName } from "@/server/jobs/dispatch";
import { EventEmitter } from "node:events";
import { readQueuePrefix, readRedisUrl, whenRedisReady } from "@/lib/redis";

const NOW = new Date("2026-11-13T10:00:00Z");
const laneByType = async () => ({ "gbp.apply": "quick", "site.build": "heavy" }) as const;

function fakeQueues() {
  const added: Array<{ lane: string; name: string; data: unknown; opts: Record<string, unknown> }> = [];
  const queueFor = (lane: string) => ({
    add: jest.fn(async (name: string, data: unknown, opts: Record<string, unknown>) => {
      added.push({ lane, name, data, opts });
    }),
  });
  return { added, queueFor: queueFor as never };
}

describe("createBullDispatcher", () => {
  it("wakes the lane's queue with a stable per-attempt id", async () => {
    const { added, queueFor } = fakeQueues();
    const dispatcher = createBullDispatcher({ laneByType, queueFor, now: () => NOW });

    await dispatcher.wake({ id: "job1", type: "site.build", attempts: 0, runAt: NOW });

    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      lane: "heavy",
      data: { jobId: "job1" },
      opts: { jobId: "job1_0", delay: 0, removeOnComplete: true, removeOnFail: true },
    });
    expect(laneQueueName("heavy")).toBe("jobs-heavy");
  });

  it("delays a wake-up until the job is due, and never goes negative", async () => {
    const { added, queueFor } = fakeQueues();
    const dispatcher = createBullDispatcher({ laneByType, queueFor, now: () => NOW });

    await dispatcher.wake({
      id: "job1",
      type: "gbp.apply",
      attempts: 2,
      runAt: new Date(NOW.getTime() + 30_000),
    });
    await dispatcher.wake({
      id: "job2",
      type: "gbp.apply",
      attempts: 1,
      runAt: new Date(NOW.getTime() - 5_000),
    });

    expect(added[0].opts).toMatchObject({ jobId: "job1_2", delay: 30_000 });
    expect(added[1].opts).toMatchObject({ jobId: "job2_1", delay: 0 });
  });

  it("skips a job type that has no lane", async () => {
    const { added, queueFor } = fakeQueues();
    const dispatcher = createBullDispatcher({ laneByType, queueFor, now: () => NOW });

    await dispatcher.wake({ id: "x", type: "mystery", attempts: 0, runAt: NOW });

    expect(added).toHaveLength(0);
  });

  it("never throws when Redis is down, so a request cannot fail because of it", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const queueFor = (() => ({
      add: async () => {
        throw new Error("redis://:secret@host ECONNREFUSED");
      },
    })) as never;
    const dispatcher = createBullDispatcher({ laneByType, queueFor, now: () => NOW });

    await expect(
      dispatcher.wake({ id: "a", type: "gbp.apply", attempts: 0, runAt: NOW })
    ).resolves.toBeUndefined();

    expect(JSON.stringify(error.mock.calls)).not.toContain("secret");
    error.mockRestore();
  });
});

describe("createBullDispatcher before the connection is ready", () => {
  it("waits for readiness so the first wake after boot is not dropped", async () => {
    const order: string[] = [];
    const queueFor = (() => {
      order.push("queue created");
      return { add: async () => void order.push("added") };
    }) as never;
    const dispatcher = createBullDispatcher({
      laneByType,
      queueFor,
      now: () => NOW,
      ready: async () => void order.push("ready"),
    });

    await dispatcher.wake({ id: "a", type: "gbp.apply", attempts: 0, runAt: NOW });

    expect(order).toEqual(["ready", "queue created", "added"]);
  });

  it("logs and skips the wake when Redis never becomes ready", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { added, queueFor } = fakeQueues();
    const dispatcher = createBullDispatcher({
      laneByType,
      queueFor,
      now: () => NOW,
      ready: async () => {
        throw new Error("RedisReadyTimeout");
      },
    });

    await expect(
      dispatcher.wake({ id: "a", type: "gbp.apply", attempts: 0, runAt: NOW })
    ).resolves.toBeUndefined();

    expect(added).toHaveLength(0);
    expect(error).toHaveBeenCalledWith("jobs: wake-up failed", { lane: "quick", error: "Error" });
    error.mockRestore();
  });
});

describe("whenRedisReady", () => {
  function fakeConnection(status: string) {
    return Object.assign(new EventEmitter(), { status }) as never as Parameters<
      typeof whenRedisReady
    >[0] &
      EventEmitter;
  }

  it("resolves at once when already ready", async () => {
    await expect(whenRedisReady(fakeConnection("ready"), 50)).resolves.toBeUndefined();
  });

  it("resolves when the connection becomes ready", async () => {
    const connection = fakeConnection("connecting");
    const wait = whenRedisReady(connection, 1000);
    connection.emit("ready");
    await expect(wait).resolves.toBeUndefined();
    expect(connection.listenerCount("ready")).toBe(0);
  });

  it("rejects on timeout and when the connection ends", async () => {
    await expect(whenRedisReady(fakeConnection("connecting"), 10)).rejects.toThrow(
      "RedisReadyTimeout"
    );
    const ended = fakeConnection("connecting");
    const wait = whenRedisReady(ended, 1000);
    ended.emit("end");
    await expect(wait).rejects.toThrow("RedisConnectionEnded");
  });
});

describe("createBullDispatcher with a hung connection", () => {
  it("gives up after the timeout instead of hanging the request", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const queueFor = (() => ({ add: () => new Promise(() => undefined) })) as never;
    const dispatcher = createBullDispatcher({
      laneByType,
      queueFor,
      now: () => NOW,
      wakeTimeoutMs: 20,
    });

    await expect(
      dispatcher.wake({ id: "a", type: "gbp.apply", attempts: 0, runAt: NOW })
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith("jobs: wake-up failed", { lane: "quick", error: "Error" });
    error.mockRestore();
  });
});

describe("redis env", () => {
  it("treats a missing or blank REDIS_URL as Redis off", () => {
    expect(readRedisUrl({})).toBeNull();
    expect(readRedisUrl({ REDIS_URL: "  " })).toBeNull();
    expect(readRedisUrl({ REDIS_URL: "redis://localhost:6381" })).toBe("redis://localhost:6381");
  });

  it("namespaces queues so stage and prod can share a Redis", () => {
    expect(readQueuePrefix({})).toBe("foundnearby");
    expect(readQueuePrefix({ QUEUE_PREFIX: "foundnearby-stage" })).toBe("foundnearby-stage");
  });
});
