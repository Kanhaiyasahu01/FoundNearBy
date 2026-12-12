import { destination } from "@tests/helpers/redirect";
import { proposeProfileFieldAction } from "@/server/actions/profile-field-actions";

const requireRole = jest.fn();
const getWorkspace = jest.fn();
const proposeProfileField = jest.fn();

jest.mock("next/navigation", () => ({
  redirect: (path: string) => jest.requireActual("@tests/helpers/redirect").throwRedirect(path),
}));
jest.mock("@/server/auth/guards", () => ({
  requireRole: (...args: unknown[]) => requireRole(...args),
}));
jest.mock("@/server/business/access", () => ({
  getWorkspace: () => getWorkspace(),
}));
jest.mock("@/server/actions/profile-field-proposal", () => ({
  proposeProfileField: (...args: unknown[]) => proposeProfileField(...args),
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
  proposeProfileField.mockResolvedValue({ ok: true, actionId: "act_1" });
});

describe("proposeProfileFieldAction", () => {
  it("prepares the change for the SESSION's business and lands on the action to confirm", async () => {
    const result = await destination(() =>
      proposeProfileFieldAction(form({ field: "phone", value: "98765 43210", businessId: "biz_FORGED" }))
    );
    expect(result).toBe("/actions/act_1");
    expect(proposeProfileField).toHaveBeenCalledWith("biz_SESSION", "phone", "98765 43210");
  });

  it("reads the hours from the editor's own field", async () => {
    await destination(() => proposeProfileFieldAction(form({ field: "hours", regularHours: '{"periods":[]}' })));
    expect(proposeProfileField).toHaveBeenCalledWith("biz_SESSION", "hours", '{"periods":[]}');
  });

  it("never prepares the name, the address or any other field", async () => {
    for (const field of ["name", "address", "description", ""]) {
      const result = await destination(() => proposeProfileFieldAction(form({ field, value: "x" })));
      expect(result).toContain("/business?contactError=");
    }
    expect(proposeProfileField).not.toHaveBeenCalled();
  });

  it("refuses a missing or oversized entry without calling Google", async () => {
    expect(await destination(() => proposeProfileFieldAction(form({ field: "phone" })))).toContain("contactError=");
    expect(await destination(() => proposeProfileFieldAction(form({ field: "website", value: "x".repeat(5000) })))).toContain("contactError=");
    expect(proposeProfileField).not.toHaveBeenCalled();
  });

  it("brings the owner back to the same editor with the reason when the change cannot be prepared", async () => {
    proposeProfileField.mockResolvedValue({ ok: false, error: "Google already shows that website." });
    const result = await destination(() => proposeProfileFieldAction(form({ field: "website", value: "a.in" })));
    expect(result).toBe("/business?contactError=Google%20already%20shows%20that%20website.&edit=website#contact-on-google");
  });

  it("sends an owner with no business to onboarding", async () => {
    getWorkspace.mockResolvedValue({ organizationId: "org_1", business: null });
    expect(await destination(() => proposeProfileFieldAction(form({ field: "phone", value: "98765 43210" })))).toBe("/onboarding");
    expect(proposeProfileField).not.toHaveBeenCalled();
  });
});
