/**
 * The website builder behind FoundNearBy, as an adapter (the same pattern as Google): FoundNearBy asks for a
 * build, a status and an editor link, and never contains a site generator. One real implementation is planned
 * (external website builder); tests use a double under `__tests__/helpers/`, never imported by `src/`.
 *
 * Nothing implements this yet (slice B3 of the plan): until it does, an approved build says so honestly.
 */
export type WebsiteBuilderStatus =
  | { state: "building" }
  | { state: "live"; liveUrl: string; deployedAt: Date }
  | { state: "failed"; reason: string };

export type WebsiteBuilderProvider = {
  /** Adapter id stored on `WebsiteSite.provider`. */
  readonly id: string;
  /** Start a build for a business with the prepared request text; returns the builder's own app id. */
  startBuild(args: { businessId: string; prompt: string; mode: "autonomous" | "collaborative" }): Promise<{ externalAppId: string }>;
  /** Where the build is now. */
  getStatus(externalAppId: string): Promise<WebsiteBuilderStatus>;
}
