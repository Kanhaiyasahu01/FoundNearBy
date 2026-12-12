import { MAPS_SCAN } from "../../config/scan-settings";
import { LocalIntelCoreError } from "../../core/errors";
import { usdToMicroUsd } from "../../core/money";
import type { MapsResultItem } from "../../ports/domain";
import {
  LocalIntelAccountError,
  LocalIntelAmbiguousSubmitError,
  LocalIntelApiError,
  LocalIntelResponseError,
  LocalIntelRetryableError,
} from "../../ports/errors";
import type {
  CollectOutcome,
  MapsRankRequest,
  SubmitBatchResult,
  SubmitOutcome,
  TaskRef,
} from "../../ports/local-data-provider";
import type { DataForSeoClient } from "./client";
import { DATAFORSEO_ENDPOINTS, STATUS_CLASSES, STATUS_CREATED, STATUS_OK } from "./config";
import { mapsResultSchema, type MapsItem, type Task } from "./envelope";

/*
 * Maps rank mapping, following the choices made in the MIT-licensed OpenGMB project
 * (packages/core/src/geogrid/drivers/dataforseo.ts, Copyright (c) 2026 Synectus Private Limited):
 *   - keep only items of type "maps_search" (ads and other blocks are dropped),
 *   - the position is `rank_group`,
 *   - the review count is `rating.votes_count`,
 *   - results are matched to the business by place id (done later, in core/score-point).
 * Changed from OpenGMB: the submit result is per request (accepted, rejected, not_submitted or unknown), tasks are
 * matched to requests by the echoed tag rather than by array position alone, and nothing is retried.
 */

const COORDINATE_DECIMALS = 7;
const TASK_REF = /^[\w-]+$/;

/** The body of one task_post entry. Zoom, depth, device and "search this area" are recorded facts, not options (rule 22). */
function toTask(request: MapsRankRequest) {
  const { lat, lng } = request.point;
  return {
    keyword: request.keyword,
    location_coordinate: `${lat.toFixed(COORDINATE_DECIMALS)},${lng.toFixed(COORDINATE_DECIMALS)},${MAPS_SCAN.zoom}z`,
    language_code: request.languageCode,
    device: MAPS_SCAN.device,
    depth: MAPS_SCAN.depth,
    search_this_area: MAPS_SCAN.searchThisArea,
    tag: request.correlationKey,
  };
}

/** Rejects a bad batch before anything is sent, so no money is spent on input that cannot work (rule 23). */
function validate(requests: readonly MapsRankRequest[]): void {
  const seen = new Set<string>();
  for (const r of requests) {
    if (r.subjectRef.trim() === "") throw new LocalIntelCoreError("INVALID_INPUT", "Every request needs a subjectRef");
    if (r.keyword.trim() === "") throw new LocalIntelCoreError("INVALID_INPUT", "Every request needs a keyword");
    if (r.languageCode.trim() === "") throw new LocalIntelCoreError("INVALID_INPUT", "Every request needs a language code");
    if (!Number.isFinite(r.point.lat) || !Number.isFinite(r.point.lng)) {
      throw new LocalIntelCoreError("INVALID_INPUT", "Every request needs a finite latitude and longitude");
    }
    if (r.correlationKey === "" || r.correlationKey.length > DATAFORSEO_ENDPOINTS.maxTagChars) {
      throw new LocalIntelCoreError(
        "INVALID_INPUT",
        `The correlation key must be 1 to ${DATAFORSEO_ENDPOINTS.maxTagChars} characters`,
      );
    }
    if (seen.has(r.correlationKey)) throw new LocalIntelCoreError("INVALID_INPUT", "Correlation keys must be unique within a batch");
    seen.add(r.correlationKey);
  }
}

/** Turns one task of a post answer into an outcome for the request it belongs to. */
function outcomeOf(request: MapsRankRequest, task: Task | undefined): SubmitOutcome {
  const correlationKey = request.correlationKey;
  if (task === undefined) return { correlationKey, status: "unknown", reason: "the provider's answer had no task for this request" };
  if (task.status_code === STATUS_CREATED && typeof task.id === "string" && TASK_REF.test(task.id)) {
    return { correlationKey, status: "accepted", taskRef: task.id };
  }
  const reason = `${task.status_code} ${(task.status_message ?? "").slice(0, 80)}`.trim();
  if ((STATUS_CLASSES.rateLimited as readonly number[]).includes(task.status_code)) {
    return { correlationKey, status: "not_submitted", reason };
  }
  if (task.status_code === STATUS_CREATED) return { correlationKey, status: "unknown", reason: "created, but the task reference is unusable" };
  return { correlationKey, status: "rejected", reason };
}

/**
 * Matches the tasks of an answer to the requests of a chunk. By the echoed tag when every task carries one (safe against
 * reordering and gaps); by position only when no task carries a tag at all and the counts agree (the sandbox does not
 * echo it); otherwise the match is ambiguous and every request is `unknown`.
 */
function match(chunk: readonly MapsRankRequest[], tasks: readonly Task[]): (Task | undefined)[] | null {
  const tagged = tasks.filter((t) => typeof t.data?.tag === "string");
  if (tagged.length === tasks.length && tasks.length > 0) {
    const byTag = new Map<string, Task>();
    for (const t of tasks) {
      const tag = t.data?.tag as string;
      if (byTag.has(tag)) return null; // the same tag twice cannot be matched
      byTag.set(tag, t);
    }
    if ([...byTag.keys()].some((tag) => !chunk.some((r) => r.correlationKey === tag))) return null; // a tag we never sent
    return chunk.map((r) => byTag.get(r.correlationKey));
  }
  if (tagged.length === 0 && tasks.length === chunk.length) return chunk.map((_, i) => tasks[i]);
  return null;
}

/**
 * Submits a batch of map searches. Splits it into the vendor's batch size, sends each chunk exactly once, and returns an
 * outcome for every request. An account problem on the first chunk throws; later it stops the run and marks the rest
 * `not_submitted`. Any other failure of a chunk marks only that chunk, so an earlier chunk's references are never lost.
 */
export async function submitMapsRank(client: DataForSeoClient, requests: readonly MapsRankRequest[]): Promise<SubmitBatchResult> {
  validate(requests);
  const outcomes: SubmitOutcome[] = [];
  let reportedCostMicroUsd = 0;
  let haltedByAccountError = false;
  const size = DATAFORSEO_ENDPOINTS.maxTasksPerPost;

  for (let at = 0; at < requests.length; at += size) {
    const chunk = requests.slice(at, at + size);
    const markAll = (status: "not_submitted" | "unknown" | "rejected", reason: string) =>
      outcomes.push(...chunk.map((r): SubmitOutcome => ({ correlationKey: r.correlationKey, status, reason })));

    if (haltedByAccountError) {
      markAll("not_submitted", "not attempted: an account problem stopped this batch");
      continue;
    }

    let envelope;
    try {
      envelope = await client.post(DATAFORSEO_ENDPOINTS.mapsTaskPost, chunk.map(toTask));
    } catch (error) {
      if (error instanceof LocalIntelAccountError) {
        if (at === 0) throw error; // nothing has been bought: let the caller fail the whole run
        haltedByAccountError = true;
        markAll("not_submitted", "an account problem stopped this batch");
      } else if (error instanceof LocalIntelRetryableError) {
        markAll("not_submitted", "the provider asked us to slow down; nothing was bought");
      } else if (error instanceof LocalIntelAmbiguousSubmitError || error instanceof LocalIntelResponseError) {
        markAll("unknown", "the outcome of this submit is unknown; reconcile before resubmitting");
      } else if (error instanceof LocalIntelApiError) {
        // A top-level refusal of the whole request: nothing was created, and the same request will be refused again.
        markAll("rejected", "the provider refused this batch");
      } else if (at === 0) {
        throw error; // nothing has been bought yet, so a bug can surface loudly
      } else {
        // Never throw once an earlier batch was accepted: its references must reach the caller.
        markAll("unknown", "an unexpected error stopped this batch; reconcile before resubmitting");
      }
      continue;
    }

    const matched = match(chunk, envelope.tasks ?? []);
    if (matched === null) {
      markAll("unknown", "the answer could not be matched to the requests; reconcile before resubmitting");
    } else {
      outcomes.push(...chunk.map((request, i) => outcomeOf(request, matched[i])));
    }
    reportedCostMicroUsd += usdToMicroUsd(envelope.cost ?? 0);
  }

  return { outcomes, reportedCostMicroUsd, haltedByAccountError };
}

/** One Maps result item in domain words. A missing position becomes 0, which scoring counts as an invalid position. */
function toDomainItem(item: MapsItem): MapsResultItem {
  return {
    position: item.rank_group ?? 0,
    placeId: item.place_id ?? null,
    title: item.title ?? null,
    address: item.address ?? null,
    rating: item.rating?.value ?? null,
    reviewCount: item.rating?.votes_count ?? null,
    category: item.category ?? null,
    additionalCategories: item.additional_categories ?? [],
  };
}

/**
 * Collects one submitted search. A task still in the vendor's queue is `not_ready`, not an error. A finished task keeps
 * only real Maps results, in the vendor's order. The reference is checked before it is put into a path.
 */
export async function collectMapsRank(client: DataForSeoClient, taskRef: TaskRef): Promise<CollectOutcome<readonly MapsResultItem[]>> {
  if (!TASK_REF.test(taskRef)) throw new LocalIntelCoreError("INVALID_INPUT", "The task reference has an unexpected form");
  const envelope = await client.get(`${DATAFORSEO_ENDPOINTS.mapsTaskGet}${encodeURIComponent(taskRef)}`);
  const task = envelope.tasks?.[0];
  if (task === undefined) throw new LocalIntelResponseError("The provider's answer had no task");
  if ((STATUS_CLASSES.notReady as readonly number[]).includes(task.status_code)) return { status: "not_ready" };
  if (task.status_code !== STATUS_OK) {
    return { status: "failed", reason: `${task.status_code} ${(task.status_message ?? "").slice(0, 80)}`.trim() };
  }
  const first = task.result?.[0];
  const parsed = mapsResultSchema.safeParse(first ?? {});
  if (!parsed.success) throw new LocalIntelResponseError("The provider's Maps result is not in the expected shape");
  const items = (parsed.data.items ?? []).filter((i) => i.type === "maps_search").map(toDomainItem);
  return { status: "ready", items, reportedCostMicroUsd: usdToMicroUsd(task.cost ?? 0) };
}
