/** Whether a backend can do something. There is no "pretend": unsupported means calling it throws (rule 10). */
export type CapabilityState = "supported" | "unsupported";

/**
 * What a provider can do right now. Product code reads this and never checks which vendor it is talking to (rule 9).
 * A new capability extends the port and this list first, then each backend answers it, "unsupported" where it cannot.
 */
export type LocalIntelCapabilities = {
  /** Where a business ranks on the map from a point (queued: submit, then collect). */
  readonly mapsRank: CapabilityState;
  /** The money left on the account. */
  readonly accountBalance: CapabilityState;
};

/** The capability names, for iteration in tests and the contract suite. */
export const CAPABILITY_NAMES = ["mapsRank", "accountBalance"] as const satisfies readonly (keyof LocalIntelCapabilities)[];
