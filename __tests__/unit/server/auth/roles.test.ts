import {
  UserRole,
  hasRole,
  homePathForRole,
  parseRole,
} from "@/server/auth/roles";

describe("parseRole", () => {
  it("keeps known roles", () => {
    expect(parseRole("ADMIN")).toBe(UserRole.ADMIN);
    expect(parseRole("AGENCY")).toBe(UserRole.AGENCY);
    expect(parseRole("OWNER")).toBe(UserRole.OWNER);
  });

  it("falls back to least privilege for unknown values", () => {
    expect(parseRole(undefined)).toBe(UserRole.OWNER);
    expect(parseRole("SUPERUSER")).toBe(UserRole.OWNER);
    expect(parseRole(42)).toBe(UserRole.OWNER);
  });
});

describe("homePathForRole", () => {
  it("sends admins to /admin and everyone else to /dashboard", () => {
    expect(homePathForRole(UserRole.ADMIN)).toBe("/admin");
    expect(homePathForRole(UserRole.OWNER)).toBe("/dashboard");
    expect(homePathForRole(UserRole.AGENCY)).toBe("/dashboard");
  });
});

describe("hasRole", () => {
  it("checks membership in the allowed list", () => {
    expect(hasRole(UserRole.OWNER, [UserRole.OWNER, UserRole.AGENCY])).toBe(
      true
    );
    expect(hasRole(UserRole.ADMIN, [UserRole.OWNER])).toBe(false);
  });
});
