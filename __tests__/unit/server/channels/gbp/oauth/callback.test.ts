import { GbpAuthError } from "@/server/channels/gbp/errors";
import { completeGbpOAuthCallback } from "@/server/channels/gbp/oauth/callback";

const requireRole = jest.fn();
const getWorkspace = jest.fn();
const getGbpProvider = jest.fn();

jest.mock("@/server/auth/guards", () => ({
  requireRole: (...args: unknown[]) => requireRole(...args),
}));
jest.mock("@/server/business/access", () => ({
  getWorkspace: () => getWorkspace(),
}));
jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => getGbpProvider(),
}));

const input = {
  params: new URLSearchParams({ code: "auth-code", state: "s", organizationId: "org_FORGED" }),
  pending: "cookie-blob",
};

function provider(completeConnect: jest.Mock) {
  return { id: "google", completeConnect };
}

beforeEach(() => {
  jest.resetAllMocks();
  requireRole.mockResolvedValue({ id: "user_1" });
});

describe("completeGbpOAuthCallback", () => {
  it("requires a signed-in owner or agency before touching the provider", async () => {
    requireRole.mockRejectedValue(new Error("NEXT_REDIRECT"));
    const completeConnect = jest.fn();
    getGbpProvider.mockReturnValue(provider(completeConnect));

    await expect(completeGbpOAuthCallback(input)).rejects.toThrow("NEXT_REDIRECT");
    expect(completeConnect).not.toHaveBeenCalled();
    expect(requireRole).toHaveBeenCalledWith(expect.arrayContaining(["OWNER", "AGENCY"]));
  });

  it("binds the grant to the session's workspace, never to a client-sent id", async () => {
    const completeConnect = jest.fn().mockResolvedValue(undefined);
    getGbpProvider.mockReturnValue(provider(completeConnect));
    getWorkspace.mockResolvedValue({ organizationId: "org_SESSION" });

    await expect(completeGbpOAuthCallback(input)).resolves.toBe("/connect-google");

    expect(completeConnect).toHaveBeenCalledWith({ organizationId: "org_SESSION" }, input);
  });

  it("falls back to onboarding when GBP is off or there is no workspace", async () => {
    getGbpProvider.mockReturnValue(null);
    getWorkspace.mockResolvedValue({ organizationId: "org_1" });
    await expect(completeGbpOAuthCallback(input)).resolves.toMatch(/^\/onboarding\?error=/);

    const completeConnect = jest.fn();
    getGbpProvider.mockReturnValue(provider(completeConnect));
    getWorkspace.mockResolvedValue(null);
    await expect(completeGbpOAuthCallback(input)).resolves.toMatch(/^\/onboarding\?error=/);
    expect(completeConnect).not.toHaveBeenCalled();
  });

  it("maps a refused connection to a fixed message and logs only the error class", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);
    getGbpProvider.mockReturnValue(
      provider(jest.fn().mockRejectedValue(new GbpAuthError("secret-token-abc leaked in message")))
    );
    getWorkspace.mockResolvedValue({ organizationId: "org_1" });

    const path = await completeGbpOAuthCallback(input);

    expect(path).toMatch(/^\/onboarding\?error=/);
    expect(decodeURIComponent(path)).not.toContain("secret-token-abc");
    expect(JSON.stringify(errors.mock.calls)).not.toContain("secret-token-abc");
    expect(errors).toHaveBeenCalledWith("GBP connect callback failed", {
      provider: "google",
      error: "GbpAuthError",
    });
    errors.mockRestore();
  });

  it("does not swallow unexpected errors", async () => {
    getGbpProvider.mockReturnValue(provider(jest.fn().mockRejectedValue(new TypeError("bug"))));
    getWorkspace.mockResolvedValue({ organizationId: "org_1" });

    await expect(completeGbpOAuthCallback(input)).rejects.toThrow("bug");
  });
});
