import { refreshListingVerificationAction } from "@/server/channels/gbp/listing-verification-actions";
import { GbpApiError, GbpNotConnectedError } from "@/server/channels/gbp/errors";

const refreshListingVerification = jest.fn();
const getWorkspace = jest.fn();
const requireRole = jest.fn();
const redirect = jest.fn();

jest.mock("next/navigation", () => ({
  // Real redirect() throws a control-flow signal; mimic that so code after it never runs.
  redirect: (url: string) => {
    redirect(url);
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));
jest.mock("@/server/auth/guards", () => ({
  requireRole: (...args: unknown[]) => requireRole(...args),
}));
jest.mock("@/server/business/access", () => ({
  getWorkspace: (...args: unknown[]) => getWorkspace(...args),
}));
jest.mock("@/server/business/progress", () => ({
  needsOnboarding: () => false,
}));
jest.mock("@/server/channels/gbp/listing-verification", () => ({
  refreshListingVerification: (...args: unknown[]) => refreshListingVerification(...args),
}));

async function run(): Promise<string> {
  await expect(refreshListingVerificationAction()).rejects.toThrow(/NEXT_REDIRECT/);
  return redirect.mock.calls[redirect.mock.calls.length - 1][0] as string;
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  requireRole.mockResolvedValue({ id: "user_1" });
  getWorkspace.mockResolvedValue({
    organizationId: "org_1",
    business: { id: "biz_1" },
  });
});

describe("refreshListingVerificationAction", () => {
  it("flashes ok when Google now shows the listing as verified", async () => {
    refreshListingVerification.mockResolvedValue({ blocked: false });
    expect(await run()).toBe("/dashboard?verify=ok");
  });

  it("flashes still while Google still shows the listing as unverified", async () => {
    refreshListingVerification.mockResolvedValue({ blocked: true });
    expect(await run()).toBe("/dashboard?verify=still");
  });

  it("asks the owner to reconnect when no Google grant is stored", async () => {
    refreshListingVerification.mockRejectedValue(new GbpNotConnectedError("not connected"));
    expect(await run()).toBe("/dashboard?verify=reconnect");
  });

  it("keeps the generic retry flash for other Google failures", async () => {
    refreshListingVerification.mockRejectedValue(new GbpApiError("boom", 500));
    expect(await run()).toBe("/dashboard?verify=error");
  });
});
