import { destination } from "@tests/helpers/redirect";
import { markFixDoneAction } from "@/server/optimization/fix-check-actions";

const requireRole = jest.fn();
const getWorkspace = jest.fn();
const requestFixCheck = jest.fn();

jest.mock("next/navigation", () => ({
  redirect: (path: string) => jest.requireActual("@tests/helpers/redirect").throwRedirect(path),
}));
jest.mock("@/server/auth/guards", () => ({
  requireRole: (...args: unknown[]) => requireRole(...args),
}));
jest.mock("@/server/business/access", () => ({
  getWorkspace: () => getWorkspace(),
}));
jest.mock("@/server/optimization/fix-check", () => ({
  requestFixCheck: (...args: unknown[]) => requestFixCheck(...args),
}));

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  jest.resetAllMocks();
  requireRole.mockResolvedValue({ id: "user_1" });
  getWorkspace.mockResolvedValue({ organizationId: "org_1", business: { id: "biz_SESSION" } });
  requestFixCheck.mockResolvedValue({ ok: true, checkAt: new Date() });
});

describe("markFixDoneAction", () => {
  it("schedules the re-check for the SESSION's business and returns to the page the owner was on", async () => {
    const result = await destination(() => markFixDoneAction(form({ ruleId: "hours", returnTo: "/tools/score", businessId: "biz_FORGED" })));

    expect(result).toBe("/tools/score");
    expect(requestFixCheck).toHaveBeenCalledWith({ businessId: "biz_SESSION", ruleId: "hours" });
  });

  it("only returns to the three known pages, never to a path taken from the form", async () => {
    for (const bad of ["https://evil.example", "//evil.example", "/admin", ""]) {
      expect(await destination(() => markFixDoneAction(form({ ruleId: "hours", returnTo: bad })))).toBe("/dashboard");
    }
    expect(await destination(() => markFixDoneAction(form({ ruleId: "hours", returnTo: "/findings" })))).toBe("/findings");
  });

  it("does nothing for a missing or oversized fix id", async () => {
    expect(await destination(() => markFixDoneAction(form({ returnTo: "/findings" })))).toBe("/dashboard");
    expect(await destination(() => markFixDoneAction(form({ ruleId: "x".repeat(200), returnTo: "/findings" })))).toBe("/dashboard");
    expect(requestFixCheck).not.toHaveBeenCalled();
  });

  it("sends an owner with no business to onboarding without scheduling anything", async () => {
    getWorkspace.mockResolvedValue({ organizationId: "org_1", business: null });
    expect(await destination(() => markFixDoneAction(form({ ruleId: "hours", returnTo: "/dashboard" })))).toBe("/onboarding");
    expect(requestFixCheck).not.toHaveBeenCalled();
  });
});
