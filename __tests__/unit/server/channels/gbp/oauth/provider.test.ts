import { randomBytes } from "node:crypto";
import { memoryTokenStore } from "@tests/helpers/memory-token-store";
import { decryptSecret } from "@/lib/secret-box";
import {
  GbpApiError,
  GbpAuthError,
  GbpNotConfiguredError,
  GbpNotConnectedError,
  GbpOAuthError,
  GbpUnsupportedError,
} from "@/server/channels/gbp/errors";
import {
  GOOGLE_GBP_ENDPOINTS,
  GOOGLE_OAUTH_IDENTITY,
  readGoogleOAuthConfig,
} from "@/server/channels/gbp/google/config";
import {
  createLocalReplicaFetch,
  LOCAL_REPLICA_TOKEN,
} from "@tests/helpers/google-api-fake/replica";
import {
  GBP_SCOPE,
  type GbpOAuthBackend,
  type GbpOAuthIdentity,
} from "@/server/channels/gbp/oauth/backend";
import { challengeFor } from "@/server/channels/gbp/oauth/pkce";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import {
  readSandboxOAuthConfig,
  SANDBOX_OAUTH_IDENTITY,
} from "@/server/channels/gbp/sandbox/oauth-config";
import type { GbpTokenStore } from "@/server/channels/gbp/token-store";

const key = randomBytes(32);
const owner = { organizationId: "org_1" };
const REDIRECT = "http://localhost:3000/api/gbp/oauth/callback";

const sandboxEnv = {
  GBP_SANDBOX_OAUTH_CLIENT_ID: "client-1",
  GBP_SANDBOX_OAUTH_CLIENT_SECRET: "super-secret",
  GBP_SANDBOX_OAUTH_REDIRECT_URI: REDIRECT,
  GBP_TOKEN_ENCRYPTION_KEY: key.toString("base64"),
};
const googleEnv = {
  GBP_GOOGLE_OAUTH_CLIENT_ID: "client-1",
  GBP_GOOGLE_OAUTH_CLIENT_SECRET: "super-secret",
  GBP_GOOGLE_OAUTH_REDIRECT_URI: REDIRECT,
  GBP_TOKEN_ENCRYPTION_KEY: key.toString("base64"),
};

/** The two real backends. Every flow test below runs against both, unchanged. */
const BACKENDS: ReadonlyArray<{
  name: string;
  identity: GbpOAuthIdentity;
  backend: GbpOAuthBackend;
}> = [
  {
    name: "sandbox",
    identity: SANDBOX_OAUTH_IDENTITY,
    backend: readSandboxOAuthConfig(sandboxEnv) as GbpOAuthBackend,
  },
  {
    name: "google",
    identity: GOOGLE_OAUTH_IDENTITY,
    backend: readGoogleOAuthConfig(googleEnv) as GbpOAuthBackend,
  },
];

const memoryStore = memoryTokenStore;

type TokenCall = Record<string, string>;

const grantJson = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe.each(BACKENDS)("OAuthGbpProvider against $name", ({ identity, backend }) => {
  /** Routes the token endpoint to `onToken` and everything else to the local GBP replica. */
  function fakeNetwork(onToken: (body: TokenCall) => Response) {
    const tokenCalls: TokenCall[] = [];
    const apiCalls: Array<{ host: string; path: string; auth: string }> = [];
    const hosts: string[] = [];
    const replica = createLocalReplicaFetch();

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
      hosts.push(url.hostname);
      if (`${url.origin}${url.pathname}` === backend.tokenUrl) {
        const body = Object.fromEntries(new URLSearchParams(init?.body as URLSearchParams));
        tokenCalls.push(body);
        return onToken(body);
      }
      const auth = new Headers(init?.headers).get("Authorization") ?? "";
      apiCalls.push({ host: url.hostname, path: url.pathname, auth });
      // Only our minted access token may reach the API; then let the replica answer.
      if (auth !== "Bearer access-1") return new Response("{}", { status: 401 });
      return replica(input, { ...init, headers: { Authorization: `Bearer ${LOCAL_REPLICA_TOKEN}` } });
    };
    return { fetchImpl, tokenCalls, apiCalls, hosts };
  }

  function makeProvider(store: GbpTokenStore, fetchImpl: typeof fetch, now?: () => number) {
    return new OAuthGbpProvider(identity, { backend, store, fetchImpl, now });
  }

  async function startFlow(provider: OAuthGbpProvider) {
    const start = await provider.beginConnect(owner);
    if (start.kind !== "redirect") throw new Error("expected a consent redirect");
    const url = new URL(start.url);
    return { url, pending: start.pending, state: url.searchParams.get("state") ?? "" };
  }

  describe("beginConnect", () => {
    it("sends the owner to this backend's consent screen with state and an S256 PKCE challenge", async () => {
      const { url, pending, state } = await startFlow(
        makeProvider(memoryStore(), fakeNetwork(() => grantJson({})).fetchImpl)
      );

      expect(`${url.origin}${url.pathname}`).toBe(backend.authorizeUrl);
      expect(url.searchParams.get("client_id")).toBe("client-1");
      expect(url.searchParams.get("redirect_uri")).toBe(REDIRECT);
      expect(url.searchParams.get("response_type")).toBe("code");
      expect(url.searchParams.get("scope")).toBe(GBP_SCOPE);
      expect(url.searchParams.get("code_challenge_method")).toBe("S256");
      expect(url.href).not.toContain("super-secret");

      // The verifier never appears in the URL; only its challenge does.
      const payload = JSON.parse(decryptSecret(pending, key) ?? "{}") as {
        provider: string;
        verifier: string;
        state: string;
        organizationId: string;
      };
      expect(url.searchParams.get("code_challenge")).toBe(challengeFor(payload.verifier));
      expect(url.href).not.toContain(payload.verifier);
      expect(payload.state).toBe(state);
      expect(payload.organizationId).toBe("org_1");
      expect(payload.provider).toBe(identity.id);
    });

    it("skips the consent screen when this organization already connected", async () => {
      const provider = makeProvider(memoryStore("1//refresh"), fakeNetwork(() => grantJson({})).fetchImpl);
      await expect(provider.beginConnect(owner)).resolves.toEqual({ kind: "ready" });
    });
  });

  describe("completeConnect", () => {
    it("verifies state, exchanges the code with the PKCE verifier and stores only the refresh token", async () => {
      const network = fakeNetwork(() =>
        grantJson({ access_token: "access-1", refresh_token: "refresh-1", scope: GBP_SCOPE })
      );
      const store = memoryStore();
      const provider = makeProvider(store, network.fetchImpl);
      const { pending, state } = await startFlow(provider);

      await provider.completeConnect(owner, {
        params: new URLSearchParams({ code: "auth-code", state }),
        pending,
      });

      const call = network.tokenCalls[0];
      expect(call.grant_type).toBe("authorization_code");
      expect(call.code).toBe("auth-code");
      expect(call.client_id).toBe("client-1");
      expect(call.client_secret).toBe("super-secret");
      expect(call.redirect_uri).toBe(REDIRECT);
      expect(challengeFor(call.code_verifier)).toBeTruthy();
      expect(store.value).toBe("refresh-1");
    });

    async function rejects(
      mutate: (flow: { pending: string; state: string }) => {
        params: URLSearchParams;
        pending: string | undefined;
      },
      options: { as?: typeof owner } = {}
    ) {
      const network = fakeNetwork(() =>
        grantJson({ access_token: "access-1", refresh_token: "refresh-1" })
      );
      const store = memoryStore();
      const provider = makeProvider(store, network.fetchImpl);
      const flow = await startFlow(provider);

      await expect(
        provider.completeConnect(options.as ?? owner, mutate(flow))
      ).rejects.toBeInstanceOf(GbpAuthError);
      // Nothing was exchanged and nothing was stored.
      expect(network.tokenCalls).toHaveLength(0);
      expect(store.value).toBeNull();
    }

    it("rejects a wrong state (login CSRF)", () =>
      rejects(({ pending }) => ({
        params: new URLSearchParams({ code: "c", state: "attacker-state" }),
        pending,
      })));

    it("rejects a callback for a different workspace", () =>
      rejects(
        ({ pending, state }) => ({ params: new URLSearchParams({ code: "c", state }), pending }),
        { as: { organizationId: "org_other" } }
      ));

    it("rejects a flow the owner took too long to finish", async () => {
      let clock = Date.now();
      const network = fakeNetwork(() =>
        grantJson({ access_token: "access-1", refresh_token: "refresh-1" })
      );
      const store = memoryStore();
      const provider = makeProvider(store, network.fetchImpl, () => clock);
      const { pending, state } = await startFlow(provider);

      clock += 11 * 60 * 1000; // past the 10-minute window
      await expect(
        provider.completeConnect(owner, { params: new URLSearchParams({ code: "c", state }), pending })
      ).rejects.toBeInstanceOf(GbpAuthError);
      expect(network.tokenCalls).toHaveLength(0);
      expect(store.value).toBeNull();

      // Control: the same flow inside the window is accepted.
      clock -= 5 * 60 * 1000;
      await provider.completeConnect(owner, { params: new URLSearchParams({ code: "c", state }), pending });
      expect(store.value).toBe("refresh-1");
    });

    it("rejects a tampered or missing pending cookie", async () => {
      await rejects(({ state }) => ({
        params: new URLSearchParams({ code: "c", state }),
        pending: "v1.aaaa.bbbb.cccc",
      }));
      await rejects(({ state }) => ({
        params: new URLSearchParams({ code: "c", state }),
        pending: undefined,
      }));
    });

    it("rejects a denied consent and a response without a code", async () => {
      await rejects(({ pending, state }) => ({
        params: new URLSearchParams({ error: "access_denied", state }),
        pending,
      }));
      await rejects(({ pending, state }) => ({ params: new URLSearchParams({ state }), pending }));
    });

    it("rejects a flow that was started for the other provider (env switched mid-consent)", async () => {
      const other = BACKENDS.find((entry) => entry.identity.id !== identity.id);
      if (!other) throw new Error("expected a second backend");
      const network = fakeNetwork(() =>
        grantJson({ access_token: "access-1", refresh_token: "refresh-1" })
      );
      const store = memoryStore();
      const started = await startFlow(
        new OAuthGbpProvider(other.identity, {
          backend: other.backend,
          store: memoryStore(),
          fetchImpl: network.fetchImpl,
        })
      );

      await expect(
        makeProvider(store, network.fetchImpl).completeConnect(owner, {
          params: new URLSearchParams({ code: "c", state: started.state }),
          pending: started.pending,
        })
      ).rejects.toBeInstanceOf(GbpAuthError);
      expect(network.tokenCalls).toHaveLength(0);
      expect(store.value).toBeNull();
    });

    it("surfaces a refused exchange as an OAuth error without leaking the code or secret", async () => {
      const network = fakeNetwork(() => grantJson({ error: "invalid_grant" }, 400));
      const store = memoryStore();
      const provider = makeProvider(store, network.fetchImpl);
      const { pending, state } = await startFlow(provider);

      const failure = await provider
        .completeConnect(owner, { params: new URLSearchParams({ code: "secret-code", state }), pending })
        .catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(GbpOAuthError);
      expect((failure as GbpOAuthError).code).toBe("invalid_grant");
      expect((failure as Error).message).not.toMatch(/secret-code|super-secret/);
      expect(store.value).toBeNull();
    });

    it("fails clearly when the server grants no refresh token", async () => {
      const network = fakeNetwork(() => grantJson({ access_token: "access-1" }));
      const provider = makeProvider(memoryStore(), network.fetchImpl);
      const { pending, state } = await startFlow(provider);

      await expect(
        provider.completeConnect(owner, { params: new URLSearchParams({ code: "c", state }), pending })
      ).rejects.toBeInstanceOf(GbpApiError);
    });
  });

  describe("listLocations", () => {
    it("asks to connect before the owner has consented", async () => {
      const provider = makeProvider(memoryStore(), fakeNetwork(() => grantJson({})).fetchImpl);
      await expect(provider.listLocations(owner)).rejects.toBeInstanceOf(GbpNotConnectedError);
    });

    it("mints an access token from the stored refresh token and sends it only to this backend's API roots", async () => {
      const network = fakeNetwork(() => grantJson({ access_token: "access-1" }));
      const provider = makeProvider(memoryStore("refresh-1"), network.fetchImpl);

      const locations = await provider.listLocations(owner);

      expect(locations.map((l) => l.title)).toContain("Sharma Hair Studio");
      expect(network.tokenCalls[0]).toMatchObject({
        grant_type: "refresh_token",
        refresh_token: "refresh-1",
      });
      expect(network.apiCalls.every((call) => call.auth === "Bearer access-1")).toBe(true);

      const allowed = new Set([
        new URL(backend.accountManagementRoot).hostname,
        new URL(backend.businessInformationRoot).hostname,
      ]);
      expect(network.apiCalls.every((call) => allowed.has(call.host))).toBe(true);
      // Accounts and locations go to their own roots (different hosts on real Google).
      expect(network.apiCalls.find((call) => call.path === "/v1/accounts")?.host).toBe(
        new URL(backend.accountManagementRoot).hostname
      );
      expect(network.apiCalls.find((call) => call.path.endsWith("/locations"))?.host).toBe(
        new URL(backend.businessInformationRoot).hostname
      );
    });

    it("forgets a revoked grant so the owner is offered Connect again", async () => {
      const network = fakeNetwork(() => grantJson({ error: "invalid_grant" }, 400));
      const store = memoryStore("refresh-1");
      const provider = makeProvider(store, network.fetchImpl);

      await expect(provider.listLocations(owner)).rejects.toBeInstanceOf(GbpNotConnectedError);
      expect(store.value).toBeNull();
    });

    it("keeps a rotated refresh token and does not drop the grant on other OAuth errors", async () => {
      const rotating = fakeNetwork(() =>
        grantJson({ access_token: "access-1", refresh_token: "refresh-2" })
      );
      const store = memoryStore("refresh-1");
      await makeProvider(store, rotating.fetchImpl).listLocations(owner);
      expect(store.value).toBe("refresh-2");

      const badClient = fakeNetwork(() => grantJson({ error: "invalid_client" }, 401));
      const keep = memoryStore("refresh-1");
      await expect(
        makeProvider(keep, badClient.fetchImpl).listLocations(owner)
      ).rejects.toBeInstanceOf(GbpOAuthError);
      expect(keep.value).toBe("refresh-1");
    });
  });

  describe("updateLocation", () => {
    const resourceName = "locations/2001";
    const find = async (provider: OAuthGbpProvider) =>
      (await provider.listLocations(owner)).find((l) => l.resourceName === resourceName);

    it("writes the approved fields with the minted token and reads back what it wrote", async () => {
      const network = fakeNetwork(() => grantJson({ access_token: "access-1" }));
      const provider = makeProvider(memoryStore("refresh-1"), network.fetchImpl);

      await provider.updateLocation(owner, `accounts/1001/${resourceName}`, {
        description: "New approved description",
        primaryPhone: "+91 99999 11111",
      });

      const write = network.apiCalls.find((call) => call.path === `/v1/${resourceName}`);
      expect(write?.auth).toBe("Bearer access-1");
      expect(write?.host).toBe(new URL(backend.businessInformationRoot).hostname);

      const after = await find(provider);
      expect(after?.description).toBe("New approved description");
      expect(after?.primaryPhone).toBe("+91 99999 11111");
      // Fields outside the patch are untouched.
      expect(after?.websiteUri).toBe("https://sharmahairstudio.example");
    });

    it("asks to connect before the owner has consented and never writes", async () => {
      const network = fakeNetwork(() => grantJson({ access_token: "access-1" }));
      const provider = makeProvider(memoryStore(), network.fetchImpl);

      await expect(
        provider.updateLocation(owner, resourceName, { description: "x" })
      ).rejects.toBeInstanceOf(GbpNotConnectedError);
      expect(network.apiCalls).toHaveLength(0);
    });

    it("refuses when this backend cannot write profiles, without calling it", async () => {
      const network = fakeNetwork(() => grantJson({ access_token: "access-1" }));
      const readOnly = new OAuthGbpProvider(
        { ...identity, capabilities: { ...identity.capabilities, writeProfile: "unsupported" } },
        { backend, store: memoryStore("refresh-1"), fetchImpl: network.fetchImpl }
      );

      await expect(
        readOnly.updateLocation(owner, resourceName, { description: "x" })
      ).rejects.toBeInstanceOf(GbpUnsupportedError);
      expect(network.apiCalls).toHaveLength(0);
      expect(network.tokenCalls).toHaveLength(0);
    });

    it("surfaces a rejected write as an API error", async () => {
      const network = fakeNetwork(() => grantJson({ access_token: "access-1" }));
      const provider = makeProvider(memoryStore("refresh-1"), network.fetchImpl);

      await expect(
        provider.updateLocation(owner, "locations/9999", { description: "x" })
      ).rejects.toBeInstanceOf(GbpApiError);
    });
  });

  describe("grantStatus and disconnect", () => {
    /** Records revoke calls; answers with `status`, or fails the network when `down`. */
    function revokeNetwork(status = 200, down = false) {
      const calls: Array<{ url: string; body: Record<string, string> }> = [];
      const fetchImpl: typeof fetch = async (input, init) => {
        if (down) throw new TypeError("network down");
        calls.push({
          url: String(input),
          body: Object.fromEntries(new URLSearchParams(init?.body as URLSearchParams)),
        });
        return new Response("{}", { status });
      };
      return { fetchImpl, calls };
    }

    it("reports whether this workspace holds an owner grant", async () => {
      const none = makeProvider(memoryStore(), revokeNetwork().fetchImpl);
      const held = makeProvider(memoryStore("refresh-1"), revokeNetwork().fetchImpl);
      expect(await none.grantStatus(owner)).toBe("not_connected");
      expect(await held.grantStatus(owner)).toBe("connected");
    });

    it("revokes at the backend when it supports that, then forgets the grant", async () => {
      const network = revokeNetwork();
      const store = memoryStore("refresh-1");

      await makeProvider(store, network.fetchImpl).disconnect(owner);

      expect(store.value).toBeNull();
      if (backend.revokeUrl) {
        expect(network.calls).toHaveLength(1);
        expect(network.calls[0].url).toBe(backend.revokeUrl);
        expect(network.calls[0].body).toMatchObject({ token: "refresh-1", client_id: "client-1" });
      } else {
        // A backend with no revoke endpoint only forgets the grant locally.
        expect(network.calls).toHaveLength(0);
      }
    });

    it("still forgets the grant when revocation fails or the backend is unreachable", async () => {
      for (const network of [revokeNetwork(500), revokeNetwork(200, true)]) {
        const store = memoryStore("refresh-1");
        const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);

        await expect(
          makeProvider(store, network.fetchImpl).disconnect(owner)
        ).resolves.toBeUndefined();

        expect(store.value).toBeNull();
        // The log carries the error class only, never the token.
        expect(JSON.stringify(errors.mock.calls)).not.toContain("refresh-1");
        errors.mockRestore();
      }
    });

    it("is idempotent when nothing is connected", async () => {
      const network = revokeNetwork();
      await makeProvider(memoryStore(), network.fetchImpl).disconnect(owner);
      expect(network.calls).toHaveLength(0);
    });

    it("treats an already-forgotten token as revoked", async () => {
      const store = memoryStore("refresh-1");
      await makeProvider(store, revokeNetwork(400).fetchImpl).disconnect(owner);
      expect(store.value).toBeNull();
    });
  });

  it("only ever uses the asking workspace's own grant (no cross-tenant listings)", async () => {
    const grants = new Map<string, string>([["org_a", "refresh-A"]]);
    const perOrgStore: GbpTokenStore = {
      async get(org) {
        return grants.get(org) ?? null;
      },
      async save(org, token) {
        grants.set(org, token);
      },
      async remove(org) {
        grants.delete(org);
      },
    };
    const network = fakeNetwork(() => grantJson({ access_token: "access-1" }));
    const provider = makeProvider(perOrgStore, network.fetchImpl);

    // Workspace B never consented: nothing is fetched, and A's token is not borrowed.
    await expect(
      provider.listLocations({ organizationId: "org_b" })
    ).rejects.toBeInstanceOf(GbpNotConnectedError);
    expect(network.tokenCalls).toHaveLength(0);
    expect(network.apiCalls).toHaveLength(0);

    await provider.listLocations({ organizationId: "org_a" });
    expect(network.tokenCalls.map((call) => call.refresh_token)).toEqual(["refresh-A"]);
  });

  it("is off, not half-working, without configuration", async () => {
    const off = new OAuthGbpProvider(identity, null);
    expect(off.isConfigured()).toBe(false);
    await expect(off.beginConnect(owner)).rejects.toBeInstanceOf(GbpNotConfiguredError);
    await expect(off.listLocations(owner)).rejects.toBeInstanceOf(GbpNotConfiguredError);
    await expect(off.grantStatus(owner)).rejects.toBeInstanceOf(GbpNotConfiguredError);
    await expect(off.disconnect(owner)).rejects.toBeInstanceOf(GbpNotConfiguredError);
  });
});

describe("backend identities", () => {
  it("never lets sandbox data pass as real Google, and the reverse", () => {
    expect(SANDBOX_OAUTH_IDENTITY).toMatchObject({ id: "sandbox", isSandbox: true });
    expect(GOOGLE_OAUTH_IDENTITY).toMatchObject({ id: "google", isSandbox: false });
  });
});

describe("readSandboxOAuthConfig", () => {
  it("derives the sandbox OAuth endpoints and serves both APIs from the sandbox host", () => {
    const parsed = readSandboxOAuthConfig(sandboxEnv);
    expect(parsed?.authorizeUrl).toBe("https://gbpsandbox.com/oauth/authorize/");
    expect(parsed?.tokenUrl).toBe("https://gbpsandbox.com/oauth/token/");
    expect(parsed?.accountManagementRoot).toBe("https://api.gbpsandbox.com");
    expect(parsed?.businessInformationRoot).toBe("https://api.gbpsandbox.com");
  });

  it("fails closed on any missing or unsafe setting", () => {
    const base = sandboxEnv;
    expect(readSandboxOAuthConfig({ ...base, GBP_SANDBOX_OAUTH_CLIENT_SECRET: "" })).toBeNull();
    expect(readSandboxOAuthConfig({ ...base, GBP_TOKEN_ENCRYPTION_KEY: "short" })).toBeNull();
    expect(readSandboxOAuthConfig({ ...base, GBP_SANDBOX_OAUTH_REDIRECT_URI: "" })).toBeNull();
    // http is only acceptable for loopback.
    expect(
      readSandboxOAuthConfig({ ...base, GBP_SANDBOX_OAUTH_REDIRECT_URI: "http://app.example/cb" })
    ).toBeNull();
    expect(
      readSandboxOAuthConfig({ ...base, GBP_SANDBOX_OAUTH_REDIRECT_URI: "https://app.example/cb" })
    ).not.toBeNull();
    // Secrets must never be pointed at Google or sent over plain http.
    expect(
      readSandboxOAuthConfig({ ...base, GBP_SANDBOX_OAUTH_BASE_URL: "https://accounts.google.com" })
    ).toBeNull();
    expect(
      readSandboxOAuthConfig({ ...base, GBP_SANDBOX_OAUTH_BASE_URL: "http://gbpsandbox.com" })
    ).toBeNull();
    expect(
      readSandboxOAuthConfig({ ...base, GBP_SANDBOX_BASE_URL: "https://mybusiness.googleapis.com" })
    ).toBeNull();
  });
});

describe("readGoogleOAuthConfig", () => {
  it("uses the real Google hosts, fixed in code", () => {
    const parsed = readGoogleOAuthConfig(googleEnv);
    expect(parsed).toMatchObject(GOOGLE_GBP_ENDPOINTS);
    expect(parsed?.authorizeUrl).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(parsed?.tokenUrl).toBe("https://oauth2.googleapis.com/token");
    expect(parsed?.revokeUrl).toBe("https://oauth2.googleapis.com/revoke");
    expect(parsed?.accountManagementRoot).not.toBe(parsed?.businessInformationRoot);
  });

  it("cannot be redirected to another host by env", () => {
    const parsed = readGoogleOAuthConfig({
      ...googleEnv,
      GBP_SANDBOX_OAUTH_BASE_URL: "https://evil.example",
      GBP_GOOGLE_OAUTH_BASE_URL: "https://evil.example",
    });
    expect(JSON.stringify(parsed)).not.toContain("evil.example");
  });

  it("fails closed on any missing or unsafe setting, and ignores the sign-in credentials", () => {
    expect(readGoogleOAuthConfig({})).toBeNull();
    expect(readGoogleOAuthConfig({ ...googleEnv, GBP_GOOGLE_OAUTH_CLIENT_SECRET: "" })).toBeNull();
    expect(readGoogleOAuthConfig({ ...googleEnv, GBP_TOKEN_ENCRYPTION_KEY: "short" })).toBeNull();
    expect(
      readGoogleOAuthConfig({ ...googleEnv, GBP_GOOGLE_OAUTH_REDIRECT_URI: "http://app.example/cb" })
    ).toBeNull();
    // Profile-only sign-in credentials must never double as Business Profile access.
    expect(
      readGoogleOAuthConfig({
        AUTH_GOOGLE_ID: "signin-id",
        AUTH_GOOGLE_SECRET: "signin-secret",
        GBP_TOKEN_ENCRYPTION_KEY: googleEnv.GBP_TOKEN_ENCRYPTION_KEY,
        GBP_GOOGLE_OAUTH_REDIRECT_URI: REDIRECT,
      })
    ).toBeNull();
  });
});

describe.each(BACKENDS)("post photos on $name", ({ identity, backend }) => {
  const input = {
    summary: "New menu",
    imageUrl: "https://res.cloudinary.com/demo/image/upload/a.jpg",
  };

  it("declares post photos as supported", () => {
    const provider = new OAuthGbpProvider(identity, {
      backend,
      store: memoryTokenStore(),
      fetchImpl: jest.fn() as unknown as typeof fetch,
    });
    expect(provider.capabilities().postMedia).toBe("supported");
  });

  it("answers unsupported with GbpUnsupportedError, never by dropping the photo", async () => {
    const fetchImpl = jest.fn();
    const provider = new OAuthGbpProvider(
      { ...identity, capabilities: { ...identity.capabilities, postMedia: "unsupported" } },
      { backend, store: memoryTokenStore(), fetchImpl: fetchImpl as unknown as typeof fetch }
    );
    await expect(
      provider.createLocalPost(owner, "accounts/1/locations/9", input)
    ).rejects.toBeInstanceOf(GbpUnsupportedError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("sandbox post photos", () => {
  it("keeps the photo through the FoundNearBy post mock and reads it back", async () => {
    const sandbox = BACKENDS[0];
    const provider = new OAuthGbpProvider(sandbox.identity, {
      backend: sandbox.backend,
      store: memoryTokenStore(),
      fetchImpl: jest.fn() as unknown as typeof fetch,
    });
    const created = await provider.createLocalPost(owner, "accounts/1/locations/9", {
      summary: "New menu",
      imageUrl: "https://res.cloudinary.com/demo/image/upload/a.jpg",
    });
    const read = await provider.getLocalPost(owner, created.name);
    expect(read?.imageUrl).toBe("https://res.cloudinary.com/demo/image/upload/a.jpg");
  });
});

describe.each(BACKENDS)("offer and event posts on $name", ({ identity, backend }) => {
  const input = {
    summary: "10% off",
    topicType: "OFFER" as const,
    event: {
      title: "Diwali sale",
      startDate: "2026-11-20",
      startTime: null,
      endDate: "2026-11-22",
      endTime: null,
    },
    offer: { couponCode: "DIWALI10", redeemUrl: null, terms: null },
  };

  it("declares offer and event posts as supported", () => {
    const provider = new OAuthGbpProvider(identity, {
      backend,
      store: memoryTokenStore(),
      fetchImpl: jest.fn() as unknown as typeof fetch,
    });
    expect(provider.capabilities().postEvents).toBe("supported");
  });

  it("answers unsupported with GbpUnsupportedError, never by posting a plain update", async () => {
    const fetchImpl = jest.fn();
    const provider = new OAuthGbpProvider(
      { ...identity, capabilities: { ...identity.capabilities, postEvents: "unsupported" } },
      { backend, store: memoryTokenStore(), fetchImpl: fetchImpl as unknown as typeof fetch }
    );
    await expect(
      provider.createLocalPost(owner, "accounts/1/locations/9", input)
    ).rejects.toBeInstanceOf(GbpUnsupportedError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("sandbox offer posts", () => {
  it("keeps topic, dates and offer through the FoundNearBy post mock and reads them back", async () => {
    const sandbox = BACKENDS[0];
    const provider = new OAuthGbpProvider(sandbox.identity, {
      backend: sandbox.backend,
      store: memoryTokenStore(),
      fetchImpl: jest.fn() as unknown as typeof fetch,
    });
    const created = await provider.createLocalPost(owner, "accounts/1/locations/9", {
      summary: "10% off",
      topicType: "OFFER",
      event: {
        title: "Diwali sale",
        startDate: "2026-11-20",
        startTime: null,
        endDate: "2026-11-22",
        endTime: null,
      },
      offer: { couponCode: "DIWALI10", redeemUrl: null, terms: null },
    });
    const read = await provider.getLocalPost(owner, created.name);
    expect(read?.topicType).toBe("OFFER");
    expect(read?.event?.title).toBe("Diwali sale");
    expect(read?.offer?.couponCode).toBe("DIWALI10");
  });
});
