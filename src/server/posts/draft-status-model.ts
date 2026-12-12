/** Where an AI post-drafting request is, in words the owner can act on. */
export type DraftPhase =
  | "queued"
  | "writing"
  | "retrying"
  | "done"
  | "failed"
  | "missing";

export type DraftProgress = {
  phase: DraftPhase;
  title: string;
  detail: string;
  /** True while the page should keep polling for a change. */
  active: boolean;
};

export type DraftJobFacts = {
  status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
  attempts: number;
  maxAttempts: number;
  createdAt: Date;
};

/** A queued job older than this probably has no free worker; say so honestly. */
export const DRAFT_STALL_MS = 2 * 60 * 1000;

/**
 * Map a `gbp.post.draft` job (plus how many drafts it actually stored) to an
 * honest status. "Done" is only claimed when drafts exist; a finished job with
 * none is reported as such, never as success. Raw job errors are not shown (they
 * can name internals); the owner gets a next step instead. Pure.
 */
export function describeDraftProgress(
  job: DraftJobFacts | null,
  draftsCreated: number,
  now = new Date()
): DraftProgress {
  if (!job) {
    return {
      phase: "missing",
      title: "We can't find that request",
      detail: "It may be old. Start a new one with Write with AI.",
      active: false,
    };
  }

  switch (job.status) {
    case "QUEUED": {
      if (job.attempts > 0) {
        return {
          phase: "retrying",
          title: "Trying again",
          detail: `The first attempt didn't work. Retrying (${job.attempts} of ${job.maxAttempts}).`,
          active: true,
        };
      }
      const stalled = now.getTime() - job.createdAt.getTime() > DRAFT_STALL_MS;
      return {
        phase: "queued",
        title: "Queued",
        detail: stalled
          ? "Still waiting for a free worker. It will start on its own; you can leave this page."
          : "Waiting for a free worker to start.",
        active: true,
      };
    }
    case "RUNNING":
      return {
        phase: "writing",
        title: "Writing your post",
        detail: "The AI is drafting from your business details. This takes a few seconds.",
        active: true,
      };
    case "SUCCEEDED":
      return draftsCreated > 0
        ? {
            phase: "done",
            title:
              draftsCreated === 1
                ? "1 draft is ready"
                : `${draftsCreated} drafts are ready`,
            detail: "Nothing is posted yet. Review, edit and approve each one.",
            active: false,
          }
        : {
            phase: "failed",
            title: "No draft was saved",
            detail:
              "The request finished without a draft. Check that Google is connected, then try again.",
            active: false,
          };
    case "FAILED":
      return {
        phase: "failed",
        title: "Couldn't write the post",
        detail:
          "The AI didn't give a usable draft after several tries. Try again, or write the post yourself.",
        active: false,
      };
  }
}

const BATCH_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Accept only the UUID we issued as a batch id; anything else is ignored. */
export function parseDraftBatch(raw: string | string[] | undefined): string | null {
  return typeof raw === "string" && BATCH_PATTERN.test(raw) ? raw : null;
}
