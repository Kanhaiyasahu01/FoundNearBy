/**
 * Background worker process. Same Docker image as the app, different command:
 *
 *   npm run worker                      # all lanes
 *   WORKER_LANES=heavy npm run worker   # only the heavy lane
 *
 * `tsconfig.worker.json` maps the `server-only` marker to a no-op, since it
 * throws outside Next's server bundler. SIGTERM (a Coolify redeploy) stops claiming and lets running jobs
 * finish; the container's stop timeout should cover the longest lane timeout.
 */
import { createWorkerConnection, readQueuePrefix, readRedisUrl } from "@/lib/redis";
import { startBullWorker } from "@/server/jobs/bull-worker";
import { jobHandlers, jobLanes } from "@/server/jobs/handlers";
import { parseWorkerLanes, typesInLanes } from "@/server/jobs/lanes";
import { prismaJobStore } from "@/server/jobs/store";
import { runWorker } from "@/server/jobs/worker";

/** Slow poll that backs up Redis wake-ups; cheap (one indexed query per lane). */
const SAFETY_NET_POLL_MS = 15_000;

async function main(): Promise<void> {
  const lanes = parseWorkerLanes(process.env.WORKER_LANES);
  const controller = new AbortController();

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      console.info(`worker: ${signal} received, finishing running jobs`);
      controller.abort();
    });
  }

  const redisUrl = readRedisUrl();
  const connection = redisUrl ? createWorkerConnection(redisUrl) : null;
  console.info(
    `worker: started, lanes=${lanes.join(",")}, mode=${connection ? "redis wake-ups + slow poll" : "postgres poll"}`
  );

  // With Redis, BullMQ delivers wake-ups instantly. The polling loop stays on
  // as the safety net (Redis down or flushed, a wake-up lost between commit and
  // add): one slow poller per lane, instead of the fast poll used without Redis.
  const bullWorkers = connection
    ? lanes.map((lane) =>
        startBullWorker({
          connection,
          prefix: readQueuePrefix(),
          store: prismaJobStore,
          handlers: jobHandlers,
          lane,
          types: typesInLanes(jobLanes, [lane]),
        })
      )
    : [];

  // Stop taking new wake-ups at once; running jobs still finish inside close().
  controller.signal.addEventListener("abort", () => {
    for (const worker of bullWorkers) void worker.close();
  });

  await Promise.all(
    lanes.map((lane) =>
      runWorker({
        store: prismaJobStore,
        handlers: jobHandlers,
        lane,
        types: typesInLanes(jobLanes, [lane]),
        signal: controller.signal,
        ...(connection ? { pollMs: SAFETY_NET_POLL_MS, concurrency: 1 } : {}),
      })
    )
  );

  await Promise.all(bullWorkers.map((worker) => worker.close()));
  await connection?.quit();
  console.info("worker: stopped");
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error("worker: fatal", { error: error instanceof Error ? error.name : "UnknownError" });
    process.exit(1);
  }
);
