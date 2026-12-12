import { GbpApiError } from "@/server/channels/gbp/errors";
import { resetCategorySearchLimit } from "@/server/channels/gbp/search-limit";

const requireRole = jest.fn();
const getWorkspace = jest.fn();
const getGbpProvider = jest.fn();
const loadGbpTarget = jest.fn();

jest.mock("next/navigation", () => ({ redirect: jest.fn() }));
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/server/auth/guards", () => ({
  requireRole: (...a: unknown[]) => requireRole(...a),
}));
jest.mock("@/server/business/access", () => ({ getWorkspace: () => getWorkspace() }));
jest.mock("@/server/channels/gbp/factory", () => ({ getGbpProvider: () => getGbpProvider() }));
jest.mock("@/server/actions/gbp-target", () => ({
  loadGbpTarget: (...a: unknown[]) => loadGbpTarget(...a),
  readRemoteContact: jest.fn(),
  resolveGbp: jest.fn(),
}));
jest.mock("@/server/actions/store", () => ({
  saveSuggestions: jest.fn(),
  suggestionIdempotencyKey: jest.fn(),
}));

import { searchCategoriesAction } from "@/server/actions/category-actions";

const searchCategories = jest.fn();
const provider = () => ({
  capabilities: () => ({ categories: "supported" }),
  searchCategories: (...a: unknown[]) => searchCategories(...a),
});

beforeEach(() => {
  jest.resetAllMocks();
  resetCategorySearchLimit();
  requireRole.mockResolvedValue({ id: "u1" });
  getWorkspace.mockResolvedValue({ organizationId: "org_1", business: { id: "biz_1" } });
  getGbpProvider.mockReturnValue(provider());
  loadGbpTarget.mockResolvedValue({ organizationId: "org_1", externalRef: "google:locations/1" });
  searchCategories.mockResolvedValue([{ id: "categories/gcid:spa", displayName: "Spa" }]);
});

describe("searchCategoriesAction", () => {
  it("returns ids and names for a valid search, using the session's organization", async () => {
    const result = await searchCategoriesAction("  spa  ");

    expect(result).toEqual({ ok: true, results: [{ id: "categories/gcid:spa", name: "Spa" }] });
    expect(searchCategories).toHaveBeenCalledWith({ organizationId: "org_1" }, "spa");
  });

  it("answers 'no matches' without calling Google for text that is too short or only symbols", async () => {
    expect(await searchCategoriesAction("a")).toEqual({ ok: true, results: [] });
    expect(await searchCategoriesAction("!!")).toEqual({ ok: true, results: [] });
    expect(await searchCategoriesAction("a&view=FULL;")).toEqual({ ok: true, results: [] });
    expect(searchCategories).not.toHaveBeenCalled();
  });

  it("says so when the connection cannot search or no listing is connected", async () => {
    getGbpProvider.mockReturnValue({ capabilities: () => ({ categories: "unsupported" }) });
    expect((await searchCategoriesAction("spa")).ok).toBe(false);

    getGbpProvider.mockReturnValue(provider());
    loadGbpTarget.mockResolvedValue(null);
    expect((await searchCategoriesAction("spa")).ok).toBe(false);
    expect(searchCategories).not.toHaveBeenCalled();
  });

  it("reports a Google failure as an error, not as 'no matches'", async () => {
    searchCategories.mockRejectedValue(new GbpApiError("boom", 503));
    const result = await searchCategoriesAction("spa");
    expect(result.ok).toBe(false);
  });

  it("stops a runaway client with the per-business limit", async () => {
    let refused = 0;
    for (let i = 0; i < 40; i += 1) {
      const result = await searchCategoriesAction("spa");
      if (!result.ok) refused += 1;
    }
    expect(refused).toBe(10);
    expect(searchCategories).toHaveBeenCalledTimes(30);
  });
});
