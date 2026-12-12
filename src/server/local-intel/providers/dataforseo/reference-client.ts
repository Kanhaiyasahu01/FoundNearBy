import { usdToMicroUsd } from "../../core/money";
import { LocalIntelApiError, LocalIntelResponseError } from "../../ports/errors";
import type { AccountBalance } from "../../ports/local-data-provider";
import type { DataForSeoClient } from "./client";
import { DATAFORSEO_ENDPOINTS } from "./config";
import { languageEntrySchema, locationEntrySchema, userDataResultSchema, type Envelope } from "./envelope";

/**
 * The one allowed reach to the LIVE address from any mode (rule 41). It reads three things that cost nothing: the account
 * balance, the list of locations for a country, and the list of languages. They come from the live address even while the
 * rest of the adapter is on the sandbox, because the sandbox answers these with dummy data (it listed India's locations
 * with the UK's code, 2026-11-27).
 *
 * Safeguards: GET only; a fixed allowlist of paths checked before any request; and a hard stop, for good, the moment any
 * answer reports a cost above zero. It is handed an already-built client for the live host, so it cannot choose a host.
 */

/** A location the vendor lists, in the vendor's own terms. The location registry (a later stage) turns these into domain words. */
export type VendorLocation = {
  readonly locationCode: number;
  readonly name: string;
  readonly type: string;
  readonly countryIso: string | null;
  readonly parentCode: number | null;
};

/** A language the vendor lists. */
export type VendorLanguage = { readonly name: string; readonly code: string };

const COUNTRY_ISO2 = /^[a-z]{2}$/;

function firstTask(envelope: Envelope) {
  const task = envelope.tasks?.[0];
  if (task === undefined) throw new LocalIntelResponseError("The provider's answer had no task");
  return task;
}

/** Reads the free reference data from the live host, with the allowlist and the cost tripwire described above. */
export class DataForSeoReferenceClient {
  private tripped = false;

  constructor(private readonly liveClient: DataForSeoClient) {}

  /** Throws unless the path is one of the three allowed reads. Runs before the request is built. */
  private assertAllowed(path: string): void {
    const allowed =
      path === DATAFORSEO_ENDPOINTS.userData ||
      path === DATAFORSEO_ENDPOINTS.languages ||
      (path.startsWith(DATAFORSEO_ENDPOINTS.locationsPrefix) &&
        COUNTRY_ISO2.test(path.slice(DATAFORSEO_ENDPOINTS.locationsPrefix.length)));
    if (!allowed) throw new LocalIntelApiError("That path is not on the free reference allowlist", null);
  }

  private async read(path: string): Promise<Envelope> {
    if (this.tripped) throw new LocalIntelApiError("A free reference call reported a cost earlier, so the reference client is stopped", null);
    this.assertAllowed(path);
    const envelope = await this.liveClient.get(path);
    const cost = Math.max(envelope.cost ?? 0, ...(envelope.tasks ?? []).map((t) => t.cost ?? 0));
    if (cost > 0) {
      this.tripped = true;
      throw new LocalIntelApiError("A free reference call reported a cost above zero; the reference client is stopped", null);
    }
    return envelope;
  }

  /** The live account balance, in micro-USD (rounded down: a balance is never overstated). */
  async balance(): Promise<AccountBalance> {
    const envelope = await this.read(DATAFORSEO_ENDPOINTS.userData);
    const parsed = userDataResultSchema.safeParse(firstTask(envelope).result?.[0]);
    if (!parsed.success) throw new LocalIntelResponseError("The account answer has no balance");
    return { balanceMicroUsd: usdToMicroUsd(parsed.data.money.balance, "down") };
  }

  /** Every location the vendor lists for a country (any type: country, state, union territory, city, postal code). */
  async locations(countryIso2: string): Promise<VendorLocation[]> {
    const iso = countryIso2.trim().toLowerCase();
    const envelope = await this.read(`${DATAFORSEO_ENDPOINTS.locationsPrefix}${iso}`);
    const list = firstTask(envelope).result ?? [];
    return list.map((entry) => {
      const parsed = locationEntrySchema.safeParse(entry);
      if (!parsed.success) throw new LocalIntelResponseError("A location entry is not in the expected shape");
      const l = parsed.data;
      return {
        locationCode: l.location_code,
        name: l.location_name,
        type: l.location_type,
        countryIso: l.country_iso_code ?? null,
        parentCode: l.location_code_parent ?? null,
      };
    });
  }

  /** Every language the vendor lists. */
  async languages(): Promise<VendorLanguage[]> {
    const envelope = await this.read(DATAFORSEO_ENDPOINTS.languages);
    const list = firstTask(envelope).result ?? [];
    return list.map((entry) => {
      const parsed = languageEntrySchema.safeParse(entry);
      if (!parsed.success) throw new LocalIntelResponseError("A language entry is not in the expected shape");
      return { name: parsed.data.language_name, code: parsed.data.language_code };
    });
  }
}
