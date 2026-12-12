import { cookies } from "next/headers";
import { destination, Redirected } from "@tests/helpers/redirect";
import { GbpApiError } from "@/server/channels/gbp/errors";
import { importGoogleProfileAction } from "@/server/business/actions";
import { disconnectGoogleAction } from "@/server/business/gbp-actions";

const requireRole = jest.fn();
const getWorkspace = jest.fn();
const getGbpProvider = jest.fn();
const findLinkedElsewhere = jest.fn();
const findLinkedInOrg = jest.fn();
const saveImportedProfile = jest.fn();
const markDisconnected = jest.fn();
const emitProfileReady = jest.fn();
const queueGbpCheck = jest.fn();
const queueReviewsSync = jest.fn();
const cookieStore = { get: jest.fn(), set: jest.fn() };

jest.mock("next/navigation", () => ({
  redirect: (path: string) => jest.requireActual("@tests/helpers/redirect").throwRedirect(path),
}));
jest.mock("next/headers", () => ({
  cookies: jest.fn(),
}));
jest.mock("@/server/auth/guards", () => ({
  requireRole: (...args: unknown[]) => requireRole(...args),
}));
jest.mock("@/server/business/access", () => ({
  getWorkspace: () => getWorkspace(),
}));
jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => getGbpProvider(),
}));
jest.mock("@/server/business/gbp-linking", () => ({
  findLocationsLinkedElsewhere: (...args: unknown[]) => findLinkedElsewhere(...args),
  findLocationsLinkedInOrganization: (...args: unknown[]) => findLinkedInOrg(...args),
}));
jest.mock("@/server/business/gbp-import", () => {
  class GbpListingAlreadyLinkedError extends Error {}
  class GbpBusinessLinkedToOtherListingError extends Error {}
  return {
    GbpListingAlreadyLinkedError,
    GbpBusinessLinkedToOtherListingError,
    saveImportedProfile: (...args: unknown[]) => saveImportedProfile(...args),
  };
});
jest.mock("@/server/business/gbp-disconnect", () => ({
  markGoogleListingsDisconnected: (...args: unknown[]) => markDisconnected(...args),
}));
jest.mock("@/server/business/onboarding", () => ({}));
jest.mock("@/server/actions/gbp-schedule", () => ({
  queueGbpCheck: (...args: unknown[]) => queueGbpCheck(...args),
  requestGbpCheck: jest.fn(),
}));
jest.mock("@/server/reputation/schedule", () => ({
  queueReviewsSync: (...args: unknown[]) => queueReviewsSync(...args),
}));
jest.mock("@/server/business/profile-ready", () => ({
  emitProfileReady: (...args: unknown[]) => emitProfileReady(...args),
}));

const WORKSPACE = { organizationId: "org_SESSION", business: null };

function importForm(overrides: Record<string, string> = {}): FormData {
  const form = new FormData();
  const fields: Record<string, string> = {
    gbpLocation: "locations/111",
    name: "Sharma Hair Studio",
    category: "Salon & Beauty Parlour",
    type: "STOREFRONT",
    city: "Pune",
    phone: "9876543210",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.append("services", "Haircut");
  return form;
}

function provider(overrides: Record<string, unknown> = {}) {
  return {
    id: "google",
    listLocations: jest.fn().mockResolvedValue([{ resourceName: "locations/111" }]),
    disconnect: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  (cookies as jest.Mock).mockResolvedValue(cookieStore);
  requireRole.mockResolvedValue({ id: "user_1" });
  getWorkspace.mockResolvedValue(WORKSPACE);
  findLinkedElsewhere.mockResolvedValue(new Set());
  findLinkedInOrg.mockResolvedValue(new Map());
  saveImportedProfile.mockResolvedValue({ businessId: "biz_1" });
});

describe("importGoogleProfileAction", () => {
  it("never reaches the provider or the database for a signed-out or wrong-role caller", async () => {
    requireRole.mockRejectedValue(new Redirected("/login"));
    getGbpProvider.mockReturnValue(provider());

    await expect(destination(() => importGoogleProfileAction(importForm()))).resolves.toBe("/login");
    expect(saveImportedProfile).not.toHaveBeenCalled();
  });

  it("rejects a forged location name before anything else runs", async () => {
    const result = await destination(() =>
      importGoogleProfileAction(importForm({ gbpLocation: "https://evil.example" }))
    );

    expect(result).toBe("/connect-google");
    expect(getGbpProvider).not.toHaveBeenCalled();
    expect(saveImportedProfile).not.toHaveBeenCalled();
  });

  it("sends validation problems back to the review screen without importing", async () => {
    getGbpProvider.mockReturnValue(provider());

    const result = await destination(() => importGoogleProfileAction(importForm({ name: "" })));

    expect(result).toContain("/connect-google?location=locations%2F111&error=");
    expect(saveImportedProfile).not.toHaveBeenCalled();
  });

  it("refuses a listing this Google account cannot manage, even if the id is well-formed", async () => {
    getGbpProvider.mockReturnValue(
      provider({ listLocations: jest.fn().mockResolvedValue([{ resourceName: "locations/999" }]) })
    );

    const result = await destination(() => importGoogleProfileAction(importForm()));

    expect(result).toContain("/connect-google?error=");
    expect(decodeURIComponent(result)).toContain("not available on this Google account");
    expect(saveImportedProfile).not.toHaveBeenCalled();
  });

  it("refuses a listing already linked to another workspace", async () => {
    getGbpProvider.mockReturnValue(provider());
    findLinkedElsewhere.mockResolvedValue(new Set(["locations/111"]));

    const result = await destination(() => importGoogleProfileAction(importForm()));

    expect(decodeURIComponent(result)).toContain("already linked to another FoundNearBy account");
    expect(findLinkedElsewhere).toHaveBeenCalledWith({
      organizationId: "org_SESSION",
      provider: "google",
      resourceNames: ["locations/111"],
    });
    expect(saveImportedProfile).not.toHaveBeenCalled();
  });

  it("imports into the session's workspace, ignoring any client-sent organization", async () => {
    getGbpProvider.mockReturnValue(provider());
    const form = importForm();
    form.set("organizationId", "org_FORGED");

    const result = await destination(() => importGoogleProfileAction(form));

    expect(result).toBe("/dashboard");
    expect(saveImportedProfile).toHaveBeenCalledWith(
      WORKSPACE,
      expect.objectContaining({ name: "Sharma Hair Studio" }),
      expect.objectContaining({
        mode: "link-active",
        provider: "google",
        locationResourceName: "locations/111",
      })
    );
    expect(emitProfileReady).toHaveBeenCalledWith("biz_1");
  });

  it("queues the first Google check AND the first review check for the new business", async () => {
    getGbpProvider.mockReturnValue(provider());

    await destination(() => importGoogleProfileAction(importForm()));

    expect(queueGbpCheck).toHaveBeenCalledWith("biz_1");
    // Not the scheduled flavour: it runs now, so the review count shows right after connecting.
    expect(queueReviewsSync).toHaveBeenCalledWith("biz_1");
  });

  it("still finishes the import when the review check cannot be queued", async () => {
    getGbpProvider.mockReturnValue(provider());
    queueReviewsSync.mockRejectedValue(new Error("queue down"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await destination(() => importGoogleProfileAction(importForm()))).toBe("/dashboard");
    expect(saveImportedProfile).toHaveBeenCalled();
  });

  it("add mode creates another business instead of touching the active one", async () => {
    getGbpProvider.mockReturnValue(provider());
    getWorkspace.mockResolvedValue({
      organizationId: "org_SESSION",
      business: { id: "biz_active" },
      businesses: [{ id: "biz_active" }],
    });

    const result = await destination(() =>
      importGoogleProfileAction(importForm({ mode: "new" }))
    );

    expect(result).toBe("/dashboard");
    expect(saveImportedProfile).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ mode: "new-business" })
    );
  });

  it("says a listing is already one of this workspace's businesses, not another account's", async () => {
    getGbpProvider.mockReturnValue(provider());
    findLinkedInOrg.mockResolvedValue(
      new Map([["locations/111", { businessId: "biz_x", businessName: "Studio X" }]])
    );

    const result = await destination(() =>
      importGoogleProfileAction(importForm({ mode: "new" }))
    );

    expect(decodeURIComponent(result)).toContain("already added as Studio X");
    expect(saveImportedProfile).not.toHaveBeenCalled();
  });

  it("turns a lost race for the same listing into the same friendly message", async () => {
    getGbpProvider.mockReturnValue(provider());
    const { GbpListingAlreadyLinkedError } = jest.requireMock("@/server/business/gbp-import");
    saveImportedProfile.mockRejectedValue(new GbpListingAlreadyLinkedError());

    const result = await destination(() => importGoogleProfileAction(importForm()));

    expect(decodeURIComponent(result)).toContain("already linked to another FoundNearBy account");
    expect(emitProfileReady).not.toHaveBeenCalled();
  });

  it("falls back gracefully when Google cannot be reached", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);
    getGbpProvider.mockReturnValue(
      provider({ listLocations: jest.fn().mockRejectedValue(new GbpApiError("boom", 503)) })
    );

    const result = await destination(() => importGoogleProfileAction(importForm()));

    expect(decodeURIComponent(result)).toContain("Could not reach Google");
    expect(saveImportedProfile).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("disconnectGoogleAction", () => {
  it("requires an owner or agency session", async () => {
    requireRole.mockRejectedValue(new Redirected("/login"));
    const active = provider();
    getGbpProvider.mockReturnValue(active);

    await expect(destination(disconnectGoogleAction)).resolves.toBe("/login");
    expect(active.disconnect).not.toHaveBeenCalled();
    expect(markDisconnected).not.toHaveBeenCalled();
  });

  it("disconnects only the session's workspace, then marks its listings as no longer connected", async () => {
    const active = provider();
    getGbpProvider.mockReturnValue(active);

    await expect(destination(disconnectGoogleAction)).resolves.toBe("/account");

    expect(active.disconnect).toHaveBeenCalledWith({ organizationId: "org_SESSION" });
    expect(markDisconnected).toHaveBeenCalledWith({
      organizationId: "org_SESSION",
      provider: "google",
    });
  });

  it("does nothing when GBP is off or there is no workspace", async () => {
    getGbpProvider.mockReturnValue(null);
    await expect(destination(disconnectGoogleAction)).resolves.toBe("/account");

    const active = provider();
    getGbpProvider.mockReturnValue(active);
    getWorkspace.mockResolvedValue(null);
    await expect(destination(disconnectGoogleAction)).resolves.toBe("/account");

    expect(active.disconnect).not.toHaveBeenCalled();
    expect(markDisconnected).not.toHaveBeenCalled();
  });

  it("keeps the listing connected if the provider could not disconnect", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);
    getGbpProvider.mockReturnValue(
      provider({ disconnect: jest.fn().mockRejectedValue(new GbpApiError("boom", 500)) })
    );

    await expect(destination(disconnectGoogleAction)).resolves.toBe("/account");

    expect(markDisconnected).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
