import type { LiveGuard } from "../../config/live-guard";
import type { PriceTable } from "../../config/prices";
import type { LocalIntelCapabilities } from "../../ports/capabilities";
import type { MapsResultItem } from "../../ports/domain";
import { LocalIntelUnsupportedError } from "../../ports/errors";
import type {
  AccountBalance,
  CollectOutcome,
  LocalDataProvider,
  MapsRankRequest,
  SubmitBatchResult,
  TaskRef,
} from "../../ports/local-data-provider";
import type { DataForSeoClient } from "./client";
import type { DataForSeoMode } from "./config";
import { collectMapsRank, submitMapsRank } from "./maps";
import { DATAFORSEO_PRICES } from "./prices";
import type { DataForSeoReferenceClient } from "./reference-client";

/** What the provider is built from. The factory is the only caller. */
export type DataForSeoProviderOptions = {
  readonly mode: DataForSeoMode;
  /** Talks to the host of `mode`. Used for every paid call. */
  readonly client: DataForSeoClient;
  /** Talks to the live host, for the free reference calls only. */
  readonly reference: DataForSeoReferenceClient;
  /**
   * False keeps every paid method switched off. The factory sets it true for the sandbox, and for the live host only when
   * a complete live-test guard is configured, so no setting alone can spend real money.
   */
  readonly paidCallsEnabled: boolean;
  /** The live-test guard. On the live host every paid request must name a subject on its list. Null on the sandbox. */
  readonly liveGuard: LiveGuard | null;
};

const PAID_OFF_REASON =
  "Paid calls on the live address are switched off until a complete live-test guard is configured.";
const PAUSED_REASON = "Real scans are paused.";
const SUBJECT_NOT_ALLOWED_REASON = "This subject is not on the list allowed for real test calls.";

/**
 * DataForSEO as a `LocalDataProvider`. Live and sandbox are this one class: only the host, and whether paid calls are
 * enabled, differ (rule 11). The balance always comes from the live host through the reference client, because the sandbox
 * balance is dummy data (rule 41).
 */
export class DataForSeoProvider implements LocalDataProvider {
  readonly id = "dataforseo";
  readonly isSandbox: boolean;

  constructor(private readonly options: DataForSeoProviderOptions) {
    this.isSandbox = options.mode === "sandbox";
  }

  capabilities(): LocalIntelCapabilities {
    return {
      mapsRank: this.options.paidCallsEnabled ? "supported" : "unsupported",
      accountBalance: "supported",
    };
  }

  prices(): PriceTable {
    return DATAFORSEO_PRICES;
  }

  async submitMapsRank(requests: readonly MapsRankRequest[]): Promise<SubmitBatchResult> {
    this.assertPaidCallsEnabled();
    this.assertSubjectsAllowed(requests);
    return submitMapsRank(this.options.client, requests);
  }

  async collectMapsRank(taskRef: TaskRef): Promise<CollectOutcome<readonly MapsResultItem[]>> {
    this.assertPaidCallsEnabled();
    return collectMapsRank(this.options.client, taskRef);
  }

  async accountBalance(): Promise<AccountBalance> {
    return this.options.reference.balance();
  }

  private assertPaidCallsEnabled(): void {
    if (!this.options.paidCallsEnabled) throw new LocalIntelUnsupportedError(PAID_OFF_REASON);
  }

  /** On the live host, refuses before anything is sent if any request names a subject outside the allowed list (rule 40). */
  private assertSubjectsAllowed(requests: readonly MapsRankRequest[]): void {
    if (this.isSandbox) return;
    const guard = this.options.liveGuard;
    if (guard?.paused) throw new LocalIntelUnsupportedError(PAUSED_REASON);
    if (guard === null || (guard.allowedSubjects !== null && requests.some((r) => !guard.allowedSubjects?.has(r.subjectRef)))) {
      throw new LocalIntelUnsupportedError(SUBJECT_NOT_ALLOWED_REASON);
    }
  }
}
