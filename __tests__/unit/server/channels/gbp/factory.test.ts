import {
  GbpNotConfiguredError,
  GbpUnsupportedError,
} from "@/server/channels/gbp/errors";
import {
  GOOGLE_CAPABILITIES,
  SANDBOX_CAPABILITIES,
} from "@/server/channels/gbp/capabilities";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import {
  readSandboxConfig,
  SandboxGbpProvider,
} from "@/server/channels/gbp/sandbox/provider";

describe("getGbpProvider", () => {
  it("fails closed when nothing is selected", () => {
    expect(getGbpProvider({})).toBeNull();
    expect(getGbpProvider({ GBP_PROVIDER: "" })).toBeNull();
    expect(getGbpProvider({ GBP_PROVIDER: "mock" })).toBeNull();
  });

  it("offers the local replica outside production only", () => {
    const provider = getGbpProvider({ GBP_PROVIDER: "local", NODE_ENV: "development" });
    expect(provider?.id).toBe("local");
    expect(provider?.isSandbox).toBe(true);
    expect(provider?.capabilities().posts).toBe("supported");
    expect(provider?.capabilities().media).toBe("supported");
    expect(getGbpProvider({ GBP_PROVIDER: "local" })?.id).toBe("local");
    expect(getGbpProvider({ GBP_PROVIDER: "local", NODE_ENV: "production" })).toBeNull();
  });

  it("returns the sandbox only when its token is present", () => {
    expect(getGbpProvider({ GBP_PROVIDER: "sandbox" })).toBeNull();
    const provider = getGbpProvider({
      GBP_PROVIDER: "sandbox",
      GBP_SANDBOX_API_TOKEN: "sk_sandbox_x",
    });
    expect(provider?.id).toBe("sandbox");
    expect(provider?.isSandbox).toBe(true);
    expect(provider?.capabilities().posts).toBe("supported");
    expect(provider?.capabilities().media).toBe("supported");
    expect(provider?.capabilities().reviews).toBe("supported");
    expect(provider?.capabilities().reviewReplies).toBe("supported");
    expect(provider?.capabilities().performance).toBe("supported");
  });

  it("refuses the shared sandbox token in production, where it would show every owner the same listings", () => {
    const shared = { GBP_PROVIDER: "sandbox", GBP_SANDBOX_API_TOKEN: "sk_sandbox_x" };
    expect(getGbpProvider({ ...shared, NODE_ENV: "development" })?.id).toBe("sandbox");
    expect(getGbpProvider({ ...shared, NODE_ENV: "production" })).toBeNull();
  });

  it("selects the consent flow when an OAuth client id is set, and fails closed if it is incomplete", () => {
    const oauth = {
      GBP_PROVIDER: "sandbox",
      GBP_SANDBOX_OAUTH_CLIENT_ID: "client",
      GBP_SANDBOX_OAUTH_CLIENT_SECRET: "secret",
      GBP_SANDBOX_OAUTH_REDIRECT_URI: "http://localhost:3000/api/gbp/oauth/callback",
      GBP_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    };
    const provider = getGbpProvider(oauth);
    expect(provider).toBeInstanceOf(OAuthGbpProvider);
    expect(provider?.id).toBe("sandbox");
    expect(provider?.isSandbox).toBe(true);

    // The static token must NOT quietly take over a broken OAuth config.
    const broken = { ...oauth, GBP_TOKEN_ENCRYPTION_KEY: "", GBP_SANDBOX_API_TOKEN: "sk_sandbox_x" };
    expect(getGbpProvider(broken)).toBeNull();
    expect(getGbpProvider({ ...oauth, GBP_SANDBOX_OAUTH_CLIENT_SECRET: "" })).toBeNull();
  });

  describe("real Google (cutover is env only)", () => {
    const sandboxEnv = {
      GBP_PROVIDER: "sandbox",
      GBP_SANDBOX_OAUTH_CLIENT_ID: "sandbox-client",
      GBP_SANDBOX_OAUTH_CLIENT_SECRET: "sandbox-secret",
      GBP_SANDBOX_OAUTH_REDIRECT_URI: "https://app.example/api/gbp/oauth/callback",
      GBP_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    };
    const googleEnv = {
      GBP_PROVIDER: "google",
      GBP_GOOGLE_OAUTH_CLIENT_ID: "google-client",
      GBP_GOOGLE_OAUTH_CLIENT_SECRET: "google-secret",
      GBP_GOOGLE_OAUTH_REDIRECT_URI: "https://app.example/api/gbp/oauth/callback",
      GBP_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    };

    it("fails closed until the Google OAuth client is configured", () => {
      expect(getGbpProvider({ GBP_PROVIDER: "google" })).toBeNull();
      // Sign-in credentials and sandbox credentials never stand in for it.
      expect(
        getGbpProvider({
          ...sandboxEnv,
          GBP_PROVIDER: "google",
          AUTH_GOOGLE_ID: "signin-id",
          AUTH_GOOGLE_SECRET: "signin-secret",
        })
      ).toBeNull();
      expect(
        getGbpProvider({ ...googleEnv, GBP_GOOGLE_OAUTH_CLIENT_SECRET: "" })
      ).toBeNull();
    });

    it("swaps the sandbox for real Google by changing env alone", () => {
      const before = getGbpProvider(sandboxEnv);
      const after = getGbpProvider({ ...sandboxEnv, ...googleEnv });

      // Same adapter class and same contract; only the identity differs.
      expect(before).toBeInstanceOf(OAuthGbpProvider);
      expect(after).toBeInstanceOf(OAuthGbpProvider);
      expect(before).toMatchObject({ id: "sandbox", isSandbox: true });
      expect(after).toMatchObject({
        id: "google",
        displayName: "Google Business Profile",
        isSandbox: false,
      });
      expect(after?.capabilities().posts).toBe("supported");
      expect(after?.capabilities().reviews).toBe("supported");
      expect(after?.capabilities().reviewReplies).toBe("supported");
    });
  });
});

describe("readSandboxConfig", () => {
  it("defaults to the public sandbox host", () => {
    expect(readSandboxConfig({ GBP_SANDBOX_API_TOKEN: "t" })).toEqual({
      baseUrl: "https://api.gbpsandbox.com",
      apiToken: "t",
    });
  });

  it("refuses to point the sandbox token at Google or at plain http", () => {
    const token = { GBP_SANDBOX_API_TOKEN: "t" };
    expect(
      readSandboxConfig({
        ...token,
        GBP_SANDBOX_BASE_URL: "https://mybusiness.googleapis.com",
      })
    ).toBeNull();
    expect(
      readSandboxConfig({ ...token, GBP_SANDBOX_BASE_URL: "http://api.gbpsandbox.com" })
    ).toBeNull();
    expect(readSandboxConfig({ ...token, GBP_SANDBOX_BASE_URL: "not a url" })).toBeNull();
  });
});

describe("SandboxGbpProvider", () => {
  it("is ready immediately when configured and throws when not", async () => {
    const ready = new SandboxGbpProvider({ baseUrl: "https://api.gbpsandbox.com", apiToken: "t" });
    await expect(ready.beginConnect({ organizationId: "o" })).resolves.toEqual({
      kind: "ready",
    });
    await expect(
      ready.completeConnect({ organizationId: "o" }, { params: new URLSearchParams(), pending: undefined })
    ).rejects.toBeInstanceOf(GbpUnsupportedError);

    const off = new SandboxGbpProvider(null);
    expect(off.isConfigured()).toBe(false);
    await expect(off.listLocations({ organizationId: "o" })).rejects.toBeInstanceOf(
      GbpNotConfiguredError
    );
  });
});

describe("categories capability per backend", () => {
  it("is supported on real Google only; local and the sandbox honestly refuse", async () => {
    expect(getGbpProvider({ GBP_PROVIDER: "local", NODE_ENV: "test" })?.capabilities().categories).toBe("unsupported");
    expect(GOOGLE_CAPABILITIES.categories).toBe("supported");
    expect(SANDBOX_CAPABILITIES.categories).toBe("unsupported");
  });

  it("services follow the same rule: supported on real Google only", () => {
    expect(getGbpProvider({ GBP_PROVIDER: "local", NODE_ENV: "test" })?.capabilities().services).toBe("unsupported");
    expect(GOOGLE_CAPABILITIES.services).toBe("supported");
    expect(SANDBOX_CAPABILITIES.services).toBe("unsupported");
  });

  it("the sandbox refuses a category search and a category write, never a fake success", async () => {
    const sandbox = new SandboxGbpProvider(null);
    await expect(sandbox.searchCategories({ organizationId: "o" }, "salon")).rejects.toBeInstanceOf(GbpUnsupportedError);
    await expect(
      sandbox.updateLocation({ organizationId: "o" }, "locations/1", {
        categories: { primaryId: "categories/gcid:a", additionalIds: [] },
      })
    ).rejects.toBeInstanceOf(GbpUnsupportedError);
  });
});
