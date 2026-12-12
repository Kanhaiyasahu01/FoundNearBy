import "server-only";

import IORedis, { type RedisOptions } from "ioredis";

/**
 * Redis is optional infrastructure: it only carries job wake-ups, never the
 * jobs themselves (Postgres is the source of truth). No `REDIS_URL` means the
 * Postgres-polling queue runs on its own.
 */
export function readRedisUrl(env: Record<string, string | undefined> = process.env): string | null {
  const url = env.REDIS_URL?.trim();
  return url ? url : null;
}

/**
 * Key namespace for every queue, so stage and prod (or two apps) can share one
 * Redis without ever seeing each other's wake-ups.
 */
export function readQueuePrefix(env: Record<string, string | undefined> = process.env): string {
  return env.QUEUE_PREFIX?.trim() || "foundnearby";
}

/**
 * Connection for adding wake-ups from a request. It fails fast (no offline
 * queue, short connect timeout) so a Redis outage can never hang an owner's tap.
 */
export function createProducerConnection(url: string): IORedis {
  return new IORedis(url, {
    ...sharedOptions,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 2000,
  });
}

/**
 * Resolve once `connection` can take commands. A fresh producer connection is
 * still handshaking on the first request after boot, and with the offline queue
 * off every command (including BullMQ's own setup) would fail. Rejects on
 * `error`/`end` or after `timeoutMs`, so an outage still fails fast.
 */
export function whenRedisReady(connection: IORedis, timeoutMs: number): Promise<void> {
  if (connection.status === "ready") return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error("RedisReadyTimeout")), timeoutMs);
    function done(error?: Error) {
      clearTimeout(timer);
      connection.off("ready", onReady);
      connection.off("end", onEnd);
      if (error) reject(error);
      else resolve();
    }
    const onReady = () => done();
    const onEnd = () => done(new Error("RedisConnectionEnded"));
    connection.once("ready", onReady);
    connection.once("end", onEnd);
  });
}

/** Connection for BullMQ workers: BullMQ requires `maxRetriesPerRequest: null` and blocks on it. */
export function createWorkerConnection(url: string): IORedis {
  return new IORedis(url, { ...sharedOptions, maxRetriesPerRequest: null });
}

const sharedOptions: RedisOptions = {
  // Log the class of a failure, never the URL (it can carry a password).
  retryStrategy: (attempt) => Math.min(attempt * 500, 5000),
};
