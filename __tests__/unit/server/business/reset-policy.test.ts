import { canResetBusiness, isResetConfirmed } from "@/server/business/reset-policy";

describe("canResetBusiness", () => {
  it("is open to every signed-in user outside production (dev, tests, demos)", () => {
    expect(canResetBusiness("anyone@example.com", { NODE_ENV: "development" })).toBe(true);
    expect(canResetBusiness(null, { NODE_ENV: "test" })).toBe(true);
    expect(canResetBusiness(undefined, {})).toBe(true);
  });

  it("is closed in production when no allowlist is set", () => {
    expect(canResetBusiness("owner@example.com", { NODE_ENV: "production" })).toBe(false);
    expect(canResetBusiness("owner@example.com", { NODE_ENV: "production", DEV_RESET_EMAILS: "" })).toBe(false);
    expect(canResetBusiness("owner@example.com", { NODE_ENV: "production", DEV_RESET_EMAILS: " , " })).toBe(false);
  });

  it("in production allows only the listed emails, ignoring case and spaces", () => {
    const env = { NODE_ENV: "production", DEV_RESET_EMAILS: " Owner@Example.com , second@example.com" };
    expect(canResetBusiness("owner@example.com", env)).toBe(true);
    expect(canResetBusiness("SECOND@example.com ", env)).toBe(true);
    expect(canResetBusiness("someone-else@example.com", env)).toBe(false);
    expect(canResetBusiness(null, env)).toBe(false);
    // A longer address that merely contains a listed one is not a match.
    expect(canResetBusiness("owner@example.com.evil.io", env)).toBe(false);
  });
});

describe("isResetConfirmed", () => {
  it("accepts the word in any case with surrounding spaces, and nothing else", () => {
    expect(isResetConfirmed("RESET")).toBe(true);
    expect(isResetConfirmed("  reset ")).toBe(true);
    expect(isResetConfirmed("")).toBe(false);
    expect(isResetConfirmed("reset it")).toBe(false);
    expect(isResetConfirmed(null)).toBe(false);
    expect(isResetConfirmed(undefined)).toBe(false);
  });
});
