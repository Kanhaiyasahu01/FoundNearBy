import "server-only";

import {
  createBullDispatcher,
  createLaneQueues,
  noopDispatcher,
  type JobDispatcher,
} from "@/server/jobs/dispatch";
import {
  createProducerConnection,
  readQueuePrefix,
  readRedisUrl,
  whenRedisReady,
} from "@/lib/redis";

let dispatcher: JobDispatcher | undefined;

/**
 * The process-wide dispatcher: BullMQ when `REDIS_URL` is set, otherwise a
 * no-op (workers then poll Postgres). Built lazily, once, and the lane registry
 * is imported on first wake-up because it pulls in modules that import the job
 * store, which is what calls this.
 */
export function getJobDispatcher(): JobDispatcher {
  if (dispatcher) return dispatcher;

  const url = readRedisUrl();
  if (!url) {
    dispatcher = noopDispatcher;
    return dispatcher;
  }
  const connection = createProducerConnection(url);
  dispatcher = createBullDispatcher({
    laneByType: async () => (await import("@/server/jobs/handlers")).jobLanes,
    queueFor: createLaneQueues(connection, readQueuePrefix()),
    ready: () => whenRedisReady(connection, 1500),
  });
  return dispatcher;
}
