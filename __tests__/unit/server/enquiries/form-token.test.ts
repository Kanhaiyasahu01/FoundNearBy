/**
 * @jest-environment node
 */
import {
  checkFormToken,
  FORM_TOKEN_MAX_AGE_SEC,
  FORM_TOKEN_MIN_AGE_SEC,
  issueFormToken,
} from "@/server/enquiries/form-token";

const ENV = {
  NODE_ENV: "test",
  AUTH_SECRET: "test-secret-for-enquiry-tokens-32b",
} as NodeJS.ProcessEnv;

describe("enquiry form token", () => {
  it("accepts a token after the minimum age", () => {
    const issuedAt = 1_700_000_000;
    const token = issueFormToken(issuedAt, ENV);
    const check = checkFormToken(
      token,
      issuedAt + FORM_TOKEN_MIN_AGE_SEC + 1,
      ENV
    );
    expect(check).toEqual({ ok: true, issuedAt });
  });

  it("rejects a token that is too fresh", () => {
    const issuedAt = 1_700_000_000;
    const token = issueFormToken(issuedAt, ENV);
    expect(checkFormToken(token, issuedAt + 1, ENV)).toEqual({
      ok: false,
      reason: "too_fresh",
    });
  });

  it("rejects a stale token", () => {
    const issuedAt = 1_700_000_000;
    const token = issueFormToken(issuedAt, ENV);
    expect(
      checkFormToken(token, issuedAt + FORM_TOKEN_MAX_AGE_SEC + 1, ENV)
    ).toEqual({ ok: false, reason: "stale" });
  });

  it("rejects a tampered MAC", () => {
    const issuedAt = 1_700_000_000;
    const token = issueFormToken(issuedAt, ENV);
    const [payload] = token.split(".");
    expect(
      checkFormToken(
        `${payload}.not-a-real-mac-value-here!!!!`,
        issuedAt + 10,
        ENV
      ).ok
    ).toBe(false);
  });

  it("rejects missing tokens", () => {
    expect(checkFormToken(null, 1, ENV)).toEqual({
      ok: false,
      reason: "missing",
    });
  });
});
