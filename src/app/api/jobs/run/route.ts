import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runDueJobs } from "@/server/jobs/kick";
import { pruneFinishedJobs } from "@/server/jobs/retention";
import { enqueueDuePilotDaily } from "@/server/pilot/schedule-due";
import { enqueueDueReviewSyncs } from "@/server/reputation/schedule-due";

/** Constant-time bearer check so the secret cannot be probed byte by byte. */
function isAuthorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Cron / scheduler entry: drains due background jobs (retries, delayed
 * read-backs), fans out due review syncs, and prunes old finished ones.
 * Protected by `CRON_SECRET`; with no secret configured the route is closed
 * (fail closed), never open.
 */
async function handle(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return new NextResponse(null, { status: 404 });
  if (!isAuthorized(request, secret)) return new NextResponse(null, { status: 401 });

  await runDueJobs(10);
  // a leading competitor-style ~45m review poll; failures must not hide that jobs ran.
  const reviewSyncs = await enqueueDueReviewSyncs({ limit: 20 }).catch(
    (error: unknown) => {
      console.error("jobs: review sync fan-out failed", {
        error: error instanceof Error ? error.name : "UnknownError",
      });
      return { considered: 0, enqueued: 0 };
    }
  );
  // daily Pilot: detect + attention snapshot (never auto-publishes).
  const pilotDaily = await enqueueDuePilotDaily({ limit: 20 }).catch(
    (error: unknown) => {
      console.error("jobs: pilot daily fan-out failed", {
        error: error instanceof Error ? error.name : "UnknownError",
      });
      return { considered: 0, enqueued: 0 };
    }
  );
  // Housekeeping rides the scheduler tick; a failure here must not hide that jobs ran.
  const pruned = await pruneFinishedJobs().catch((error: unknown) => {
    console.error("jobs: prune failed", { error: error instanceof Error ? error.name : "UnknownError" });
    return 0;
  });
  return NextResponse.json({
    ok: true,
    pruned,
    reviewSyncsEnqueued: reviewSyncs.enqueued,
    pilotDailyEnqueued: pilotDaily.enqueued,
  });
}

export const GET = handle;
export const POST = handle;
