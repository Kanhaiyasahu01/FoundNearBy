import type { ClaimedJob, JobStore } from "@/server/jobs/types";

export type MemoryJob = ClaimedJob & {
  status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
  runAt: Date;
  lastError: string | null;
};

/** In-memory `JobStore` for runner tests: same claim/attempt semantics, no database. */
export function memoryJobStore(
  jobs: Array<Pick<MemoryJob, "id" | "type"> & Partial<MemoryJob>>
): { store: JobStore; jobs: MemoryJob[]; heartbeats: string[] } {
  const heartbeats: string[] = [];
  const rows: MemoryJob[] = jobs.map((job) => ({
    payload: {},
    attempts: 0,
    maxAttempts: 3,
    status: "QUEUED",
    runAt: new Date(0),
    lastError: null,
    ...job,
  }));
  const byId = (id: string) => rows.find((row) => row.id === id) as MemoryJob;

  const store: JobStore = {
    async claimNext(now, types) {
      const next = rows
        .filter(
          (row) =>
            row.status === "QUEUED" &&
            row.runAt <= now &&
            (types === undefined || types.includes(row.type))
        )
        .sort((a, b) => a.runAt.getTime() - b.runAt.getTime())[0];
      if (!next) return null;
      next.status = "RUNNING";
      next.attempts += 1;
      return { ...next };
    },
    async extendLock(id, attempt) {
      const row = byId(id);
      if (row.status !== "RUNNING" || row.attempts !== attempt) return false;
      heartbeats.push(id);
      return true;
    },
    async markSucceeded(id, attempt) {
      const row = byId(id);
      if (row.status !== "RUNNING" || row.attempts !== attempt) return false;
      row.status = "SUCCEEDED";
      return true;
    },
    async markRetry(id, attempt, error, runAt) {
      const row = byId(id);
      if (row.status !== "RUNNING" || row.attempts !== attempt) return false;
      Object.assign(row, { status: "QUEUED", lastError: error, runAt });
      return true;
    },
    async markFailed(id, attempt, error) {
      const row = byId(id);
      if (row.status !== "RUNNING" || row.attempts !== attempt) return false;
      Object.assign(row, { status: "FAILED", lastError: error });
      return true;
    },
  };
  return { store, jobs: rows, heartbeats };
}
