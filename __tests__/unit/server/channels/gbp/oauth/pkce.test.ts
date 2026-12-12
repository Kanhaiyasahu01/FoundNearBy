import {
  challengeFor,
  createOAuthState,
  createPkce,
} from "@/server/channels/gbp/oauth/pkce";

describe("pkce", () => {
  it("matches the RFC 7636 appendix B example", () => {
    expect(challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
    );
  });

  it("creates a verifier of at least 43 URL-safe characters and its S256 challenge", () => {
    const pkce = createPkce();
    expect(pkce.verifier).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(pkce.challenge).toBe(challengeFor(pkce.verifier));
  });

  it("never repeats a verifier or state", () => {
    expect(createPkce().verifier).not.toBe(createPkce().verifier);
    expect(createOAuthState()).not.toBe(createOAuthState());
  });
});
