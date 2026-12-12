import {
  DRAFT_STALL_MS,
  describeDraftProgress,
  parseDraftBatch,
  type DraftJobFacts,
} from "@/server/posts/draft-status-model";

const NOW = new Date("2026-11-16T09:00:00Z");

function job(over: Partial<DraftJobFacts> = {}): DraftJobFacts {
  return {
    status: "QUEUED",
    attempts: 0,
    maxAttempts: 3,
    createdAt: new Date(NOW.getTime() - 1000),
    ...over,
  };
}

describe("describeDraftProgress", () => {
  it("reports queued, then writing, while polling stays on", () => {
    const queued = describeDraftProgress(job(), 0, NOW);
    expect(queued).toMatchObject({ phase: "queued", active: true });
    const writing = describeDraftProgress(job({ status: "RUNNING", attempts: 1 }), 0, NOW);
    expect(writing).toMatchObject({ phase: "writing", active: true });
  });

  it("says so when a queued job has waited too long", () => {
    const stale = job({ createdAt: new Date(NOW.getTime() - DRAFT_STALL_MS - 1) });
    expect(describeDraftProgress(stale, 0, NOW).detail).toMatch(/still waiting/i);
  });

  it("shows a retry once the first attempt failed", () => {
    const retrying = describeDraftProgress(job({ attempts: 1 }), 0, NOW);
    expect(retrying.phase).toBe("retrying");
    expect(retrying.detail).toContain("1 of 3");
    expect(retrying.active).toBe(true);
  });

  it("claims done only when drafts exist, and stops polling", () => {
    const done = describeDraftProgress(job({ status: "SUCCEEDED", attempts: 1 }), 3, NOW);
    expect(done).toMatchObject({ phase: "done", title: "3 drafts are ready", active: false });
    expect(
      describeDraftProgress(job({ status: "SUCCEEDED", attempts: 1 }), 1, NOW).title
    ).toBe("1 draft is ready");
  });

  it("never reports success for a finished job that saved nothing", () => {
    const empty = describeDraftProgress(job({ status: "SUCCEEDED" }), 0, NOW);
    expect(empty).toMatchObject({ phase: "failed", active: false });
  });

  it("reports a dead-lettered job as failed without leaking internals", () => {
    const failed = describeDraftProgress(job({ status: "FAILED", attempts: 3 }), 0, NOW);
    expect(failed).toMatchObject({ phase: "failed", active: false });
    expect(failed.detail).not.toMatch(/error|exception|stack/i);
  });

  it("handles an unknown request", () => {
    expect(describeDraftProgress(null, 0, NOW)).toMatchObject({
      phase: "missing",
      active: false,
    });
  });
});

describe("parseDraftBatch", () => {
  it("accepts only the uuid we issue", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    expect(parseDraftBatch(id)).toBe(id);
    expect(parseDraftBatch("gbp.local_post:other:1")).toBeNull();
    expect(parseDraftBatch(["x"])).toBeNull();
    expect(parseDraftBatch(undefined)).toBeNull();
  });
});
