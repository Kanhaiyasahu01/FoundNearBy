import type { PriceTable } from "../config/prices";
import type { LocalIntelCapabilities } from "./capabilities";
import type { GeoPoint, MapsResultItem } from "./domain";

/**
 * The contract for a source of local search data. It returns domain types only: no vendor field names, and geography is
 * a plain point and an ISO language code. Each backend translates these into whatever its vendor needs (rule 7).
 *
 * Queued work is split in two. `submit*` sends a batch and returns a task reference for each accepted point; `collect*`
 * asks for one reference's result later. The job layer stores every reference before a point counts as submitted, so a
 * retry resubmits only points without one (rule 27).
 */

/** An opaque reference to a task a provider is working on. Stored by the job layer, passed back to `collect*`. */
export type TaskRef = string;

/** One map-rank search: the best-matching businesses for a keyword, as seen from one point. */
export type MapsRankRequest = {
  /** The tracked business this spend belongs to. Needed by the live-test guard and the ledger, so it is on every paid request. */
  readonly subjectRef: string;
  /**
   * Our correlation key for this point, such as `runId:keyword:row:col`. The provider echoes it back so a response can be
   * matched to a request. It is NOT de-duplication: the provider will happily buy the same search twice (rule 27).
   */
  readonly correlationKey: string;
  readonly keyword: string;
  /** ISO 639-1 language, for example "en" or "hi". Never defaulted (rule 42). */
  readonly languageCode: string;
  readonly point: GeoPoint;
};

/**
 * The result for one request of a submitted batch. Four answers, because the job layer treats each differently:
 * - `accepted`: bought; store the reference before anything else.
 * - `rejected`: the provider refused this search; sending the same request again will fail the same way.
 * - `not_submitted`: nothing was bought for it (rate limit, a stopped batch); safe to submit again later.
 * - `unknown`: it may or may not exist at the provider; reconcile before any resubmit, or it may be bought twice.
 */
export type SubmitOutcome =
  | { readonly correlationKey: string; readonly status: "accepted"; readonly taskRef: TaskRef }
  | { readonly correlationKey: string; readonly status: "rejected"; readonly reason: string }
  | { readonly correlationKey: string; readonly status: "not_submitted"; readonly reason: string }
  | { readonly correlationKey: string; readonly status: "unknown"; readonly reason: string };

/** What a batch submit returns. */
export type SubmitBatchResult = {
  /** One outcome per request, in request order. */
  readonly outcomes: readonly SubmitOutcome[];
  /** What the provider reported charging for the accepted tasks, in micro-USD. The ledger settles with this, not an estimate. */
  readonly reportedCostMicroUsd: number;
  /**
   * True when an account problem stopped the batch part-way. Requests not yet attempted are `not_submitted` and were not
   * bought; the caller should stop the whole run and alert. An account problem on the very first request throws
   * `LocalIntelAccountError` instead.
   */
  readonly haltedByAccountError: boolean;
};

/** The answer to collecting one task. */
export type CollectOutcome<T> =
  | { readonly status: "ready"; readonly items: T; readonly reportedCostMicroUsd: number }
  | { readonly status: "not_ready" }
  | { readonly status: "failed"; readonly reason: string };

/** Money left on the account, in micro-USD. */
export type AccountBalance = { readonly balanceMicroUsd: number };

/** A source of local search data. Built by `getLocalDataProvider` and never imported by vendor name. */
export interface LocalDataProvider {
  /** A stable name for logs and rows, such as "dataforseo". Product code never branches on it (rule 9). */
  readonly id: string;
  /** True when this backend answers with sample data. Rows then carry `dataSource: "sandbox"` and screens badge them. */
  readonly isSandbox: boolean;

  /** What this backend can do right now. */
  capabilities(): LocalIntelCapabilities;

  /**
   * This vendor's price table, so estimates and the spend ledger use the active vendor's real numbers. Swapping vendors
   * swaps prices with no other edit.
   */
  prices(): PriceTable;

  /**
   * Sends a batch of map-rank searches (the adapter splits it into the vendor's batch size). Never retried inside the
   * adapter, because a repeat could buy the same search twice. Every request gets its own outcome, so a partly accepted or
   * partly ambiguous batch loses nothing; invalid input throws before anything is sent.
   */
  submitMapsRank(requests: readonly MapsRankRequest[]): Promise<SubmitBatchResult>;

  /** Asks for one submitted search's result. Safe to repeat. Items are in result order and may include several per business. */
  collectMapsRank(taskRef: TaskRef): Promise<CollectOutcome<readonly MapsResultItem[]>>;

  /** The account balance. A free call. */
  accountBalance(): Promise<AccountBalance>;
}
