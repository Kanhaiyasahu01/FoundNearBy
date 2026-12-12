import { destination } from "@tests/helpers/redirect";
import { GbpApiError } from "@/server/channels/gbp/errors";
import { resetBusinessAction } from "@/server/business/reset-actions";

const requireRole = jest.fn();
const getWorkspace = jest.fn();
const getGbpProvider = jest.fn();
const resetBusiness = jest.fn();
const clearActiveBusinessCookie = jest.fn();

jest.mock("next/navigation", () => ({
  redirect: (path: string) => jest.requireActual("@tests/helpers/redirect").throwRedirect(path),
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
jest.mock("@/server/business/reset", () => ({
  resetBusiness: (...args: unknown[]) => resetBusiness(...args),
}));
jest.mock("@/server/business/active-business", () => ({
  clearActiveBusinessCookie: () => clearActiveBusinessCookie(),
}));

const WORKSPACE = { organizationId: "org_SESSION", business: { id: "biz_1", name: "Sunrise Medical Store" } };

function form(confirm?: string): FormData {
  const data = new FormData();
  if (confirm !== undefined) data.set("confirm", confirm);
  // A forged business or organization from the page must never be used.
  data.set("businessId", "biz_FORGED");
  data.set("organizationId", "org_FORGED");
  return data;
}

/** A provider with a spy on every method, so a test can prove nothing but `disconnect` was called. */
function provider() {
  return {
    id: "google",
    disconnect: jest.fn().mockResolvedValue(undefined),
    listLocations: jest.fn(),
    applyProfileUpdate: jest.fn(),
    submitReviewReply: jest.fn(),
    createPost: jest.fn(),
    uploadMedia: jest.fn(),
  };
}

const ENV = process.env as Record<string, string | undefined>;
const savedEnv = { NODE_ENV: ENV.NODE_ENV, DEV_RESET_EMAILS: ENV.DEV_RESET_EMAILS };

beforeEach(() => {
  jest.resetAllMocks();
  ENV.NODE_ENV = "test";
  delete ENV.DEV_RESET_EMAILS;
  requireRole.mockResolvedValue({ id: "user_1", email: "owner@example.com" });
  getWorkspace.mockResolvedValue(WORKSPACE);
  resetBusiness.mockResolvedValue({ ok: true, othersRemain: false });
});

afterAll(() => {
  ENV.NODE_ENV = savedEnv.NODE_ENV;
  if (savedEnv.DEV_RESET_EMAILS === undefined) delete ENV.DEV_RESET_EMAILS;
  else ENV.DEV_RESET_EMAILS = savedEnv.DEV_RESET_EMAILS;
});

describe("resetBusinessAction", () => {
  it("does nothing in production for an email that is not on the allowlist", async () => {
    ENV.NODE_ENV = "production";
    getGbpProvider.mockReturnValue(provider());

    expect(await destination(() => resetBusinessAction(form("RESET")))).toBe("/account");
    expect(resetBusiness).not.toHaveBeenCalled();
    expect(getGbpProvider).not.toHaveBeenCalled();
  });

  it("works in production for an allowlisted email", async () => {
    ENV.NODE_ENV = "production";
    ENV.DEV_RESET_EMAILS = "Owner@Example.com";
    getGbpProvider.mockReturnValue(provider());

    expect(await destination(() => resetBusinessAction(form("RESET")))).toBe("/onboarding");
    expect(resetBusiness).toHaveBeenCalled();
  });

  it("needs the typed word: without it nothing is deleted", async () => {
    getGbpProvider.mockReturnValue(provider());

    expect(await destination(() => resetBusinessAction(form()))).toBe("/account?reset=confirm");
    expect(await destination(() => resetBusinessAction(form("delete")))).toBe("/account?reset=confirm");
    expect(resetBusiness).not.toHaveBeenCalled();
  });

  it("resets the SESSION's active business, ignoring any business or organization sent by the page", async () => {
    getGbpProvider.mockReturnValue(provider());

    await destination(() => resetBusinessAction(form("reset")));

    expect(resetBusiness).toHaveBeenCalledWith({ organizationId: "org_SESSION", businessId: "biz_1" });
    expect(clearActiveBusinessCookie).toHaveBeenCalled();
  });

  it("withdraws FoundNearBy's Google access when it was the last business, and makes NO write to the real listing", async () => {
    const google = provider();
    getGbpProvider.mockReturnValue(google);

    expect(await destination(() => resetBusinessAction(form("RESET")))).toBe("/onboarding");

    expect(google.disconnect).toHaveBeenCalledWith({ organizationId: "org_SESSION" });
    expect(google.applyProfileUpdate).not.toHaveBeenCalled();
    expect(google.submitReviewReply).not.toHaveBeenCalled();
    expect(google.createPost).not.toHaveBeenCalled();
    expect(google.uploadMedia).not.toHaveBeenCalled();
  });

  it("keeps Google connected while other businesses on the account still use it", async () => {
    const google = provider();
    getGbpProvider.mockReturnValue(google);
    resetBusiness.mockResolvedValue({ ok: true, othersRemain: true });

    expect(await destination(() => resetBusinessAction(form("RESET")))).toBe("/onboarding");
    expect(google.disconnect).not.toHaveBeenCalled();
  });

  it("still finishes when Google's revoke fails, because the business is already gone", async () => {
    const google = provider();
    google.disconnect.mockRejectedValue(new GbpApiError("revoke failed", 500));
    getGbpProvider.mockReturnValue(google);
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await destination(() => resetBusinessAction(form("RESET")))).toBe("/onboarding");
    expect(clearActiveBusinessCookie).toHaveBeenCalled();
  });

  it("sends an owner with no business to onboarding without deleting", async () => {
    getWorkspace.mockResolvedValue({ organizationId: "org_SESSION", business: null });
    getGbpProvider.mockReturnValue(provider());

    expect(await destination(() => resetBusinessAction(form("RESET")))).toBe("/onboarding");
    expect(resetBusiness).not.toHaveBeenCalled();
  });

  it("leaves everything alone when the business is not found", async () => {
    getGbpProvider.mockReturnValue(provider());
    resetBusiness.mockResolvedValue({ ok: false, reason: "not_found" });

    expect(await destination(() => resetBusinessAction(form("RESET")))).toBe("/account");
    expect(clearActiveBusinessCookie).not.toHaveBeenCalled();
  });
});
