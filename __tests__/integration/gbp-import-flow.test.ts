import { buildImportDraft } from "@/server/business/gbp-import-draft";
import { profileSchema } from "@/server/business/schemas";
import { getGbpProvider } from "@/server/channels/gbp/factory";

/**
 * The owner-visible import path across modules, with no database or network:
 * env picks the provider, the provider lists locations, the importer turns one
 * into a reviewable draft, and the profile validator decides whether the owner
 * can confirm it. The offline replica stands in for any Google-shaped backend.
 */
describe("Google import flow (provider -> draft -> validation)", () => {
  const owner = { organizationId: "org_1" };
  const local = { GBP_PROVIDER: "local", NODE_ENV: "test" };

  it("turns a complete listing into a draft the owner can confirm as-is", async () => {
    const provider = getGbpProvider(local);
    if (!provider) throw new Error("expected the local provider");

    const locations = await provider.listLocations(owner);
    const complete = locations.find((entry) => entry.title === "Sharma Hair Studio");
    if (!complete) throw new Error("expected the complete fixture listing");

    const { draft, missing } = buildImportDraft(complete, null);

    expect(missing).toEqual([]);
    const parsed = profileSchema.safeParse({ ...draft, googleProfileUrl: "" });
    expect(parsed.success).toBe(true);
  });

  it("never lets a sparse listing through without the owner filling the gaps", async () => {
    const provider = getGbpProvider(local);
    if (!provider) throw new Error("expected the local provider");

    const sparse = (await provider.listLocations(owner)).map((location) =>
      buildImportDraft(location, null)
    ).find((result) => result.missing.length > 0);
    if (!sparse) throw new Error("expected a listing with gaps");

    expect(profileSchema.safeParse({ ...sparse.draft, googleProfileUrl: "" }).success).toBe(false);
  });

  it("is off, not half-working, when the environment cannot support the provider", () => {
    expect(getGbpProvider({})).toBeNull();
    expect(getGbpProvider({ GBP_PROVIDER: "google" })).toBeNull();
    // Offline test data is refused in production so invented businesses are never offered to owners.
    expect(getGbpProvider({ GBP_PROVIDER: "local", NODE_ENV: "production" })).toBeNull();
  });
});
