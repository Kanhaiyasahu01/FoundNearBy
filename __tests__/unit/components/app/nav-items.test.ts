import {
  isToolsTabPath,
  navItemsForRole,
} from "@/components/app/nav-items";
import { UserRole } from "@/server/auth/roles";

describe("navItemsForRole", () => {
  it("gives owners Home · Automation · Tools · Reviews · Account, with Tools in the exact centre", () => {
    const items = navItemsForRole(UserRole.OWNER);
    expect(items.map((i) => i.href)).toEqual([
      "/dashboard",
      "/automation",
      "/tools",
      "/reviews",
      "/account",
    ]);
    expect(items).toHaveLength(5);
    expect(items[Math.floor(items.length / 2)].href).toBe("/tools");
    expect(items.find((i) => i.href === "/reviews")?.label).toBe("Reviews");
  });

  it("keeps admin nav minimal", () => {
    const items = navItemsForRole(UserRole.ADMIN);
    expect(items.map((i) => i.href)).toEqual(["/admin", "/account"]);
  });
});

describe("isToolsTabPath", () => {
  it("lights Tools for the hub, every tool under it and the audit report", () => {
    for (const path of ["/tools", "/tools/audit", "/tools/actions", "/tools/pilot", "/tools/posts", "/tools/score", "/audit/abc"]) {
      expect(isToolsTabPath(path)).toBe(true);
    }
  });

  it("does not light Tools for Reviews (its own tab), Home, Automation, Account or an unknown path", () => {
    for (const path of ["/reviews", "/reviews/anything", "/dashboard", "/automation", "/account", "/toolsmith", null]) {
      expect(isToolsTabPath(path)).toBe(false);
    }
  });
});
