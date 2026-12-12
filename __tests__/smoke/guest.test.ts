/**
 * Post-deploy smoke checks as an anonymous visitor. Read-only: it creates
 * nothing and needs no credentials (the one POST sends a wrong secret and must
 * be rejected), so it is safe to run against production right after a deploy.
 *
 *   SMOKE_BASE_URL=https://app.example.com npm run test:smoke
 */
const base = (process.env.SMOKE_BASE_URL ?? "").replace(/\/$/, "");

/** Pages that require sign-in. With Cache Components a guest gets a 200 whose stream redirects to /login. */
const PRIVATE_PATHS = [
  "/dashboard",
  "/account",
  "/businesses/new",
  "/automation",
  "/reviews",
  "/activity",
  "/onboarding",
  "/connect-google",
  "/actions/some-action-id",
  "/tools/actions",
  "/tools/pilot",
  "/tools/posts",
  "/tools/photos",
  "/tools/audit",
  "/tools/business",
  "/tools/businesses",
  "/tools/templates",
  "/tools/reviews",
  "/tools/enquiries",
  "/tools/calendar",
  "/tools/reports",
  "/admin",
  "/admin/jobs",
];

/** UI that only a signed-in owner may ever see in the HTML. */
const SIGNED_IN_MARKERS = ["Sign out", "Disconnect Google", "Connect Google"];

async function get(path: string) {
  const startedAt = Date.now();
  const response = await fetch(`${base}${path}`, {
    redirect: "manual",
    headers: { Accept: "text/html" },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.text();
  return { response, body, ms: Date.now() - startedAt };
}

/** Either an HTTP redirect to /login, or the streamed redirect Next.js emits for guests. */
function redirectsToLogin(result: Awaited<ReturnType<typeof get>>): boolean {
  const location = result.response.headers.get("location") ?? "";
  if (result.response.status >= 300 && result.response.status < 400) {
    return location.endsWith("/login");
  }
  return result.body.includes("NEXT_REDIRECT;replace;/login");
}

describe("public pages", () => {
  it.each(["/", "/login"])("%s responds 200 with HTML", async (path) => {
    const { response, body, ms } = await get(path);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(body.length).toBeGreaterThan(1_000);
    // A 20s fetch timeout is the hard stop; this is the "feels broken" budget.
    expect(ms).toBeLessThan(10_000);
  });

  it("does not ship secrets or server stack traces in the HTML", async () => {
    const { body } = await get("/login");

    expect(body).not.toMatch(/AUTH_SECRET|GBP_TOKEN_ENCRYPTION_KEY|client_secret|DATABASE_URL/i);
    expect(body).not.toMatch(/at [\w.<>]+ \(.*node_modules/);
  });
});

describe("guest access to private pages", () => {
  it.each(PRIVATE_PATHS)("%s sends a guest to /login without leaking signed-in UI", async (path) => {
    const result = await get(path);

    expect(result.response.status).toBeLessThan(500);
    expect(redirectsToLogin(result)).toBe(true);
    for (const marker of SIGNED_IN_MARKERS) {
      expect(result.body).not.toContain(marker);
    }
  });
});

/** Path aliases (next.config.ts redirects). `/tools` is the hub page now. */
const MOVED_PATHS: readonly (readonly [string, string])[] = [
  ["/actions", "/tools/actions"],
  ["/posts", "/tools/posts"],
  ["/media", "/tools/photos"],
  ["/audit", "/tools/audit"],
  ["/business", "/tools/business"],
  ["/businesses", "/tools/businesses"],
  ["/account/templates", "/tools/templates"],
  ["/tools/connect", "/connect-google"],
];

describe("moved URLs", () => {
  it.each(MOVED_PATHS)("%s redirects to %s", async (from, to) => {
    const { response } = await get(from);

    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.status).toBeLessThan(400);
    expect(new URL(response.headers.get("location") ?? "", base).pathname).toBe(
      to
    );
  });

  it("keeps the query string (error messages survive the hop)", async () => {
    const { response } = await get("/posts?error=Hello");

    expect(response.headers.get("location") ?? "").toContain("error=Hello");
  });
});

describe("Google OAuth callback as a guest", () => {
  it("redirects to /login, never 500s, and never echoes the code or state", async () => {
    const { response, body } = await get(
      "/api/gbp/oauth/callback?code=SMOKE_CODE_123&state=SMOKE_STATE_456"
    );

    expect(response.status).toBeLessThan(500);
    expect(response.headers.get("location") ?? "").toMatch(/\/login$/);
    expect(body).not.toContain("SMOKE_CODE_123");
    expect(body).not.toContain("SMOKE_STATE_456");
    expect(response.headers.get("location") ?? "").not.toContain("SMOKE_CODE_123");
  });

  it("clears any pending flow cookie it was handed", async () => {
    const { response } = await get("/api/gbp/oauth/callback");

    const cookies = response.headers.get("set-cookie") ?? "";
    expect(cookies).toContain("gbp_oauth_pending=");
    expect(cookies.toLowerCase()).toContain("max-age=0");
  });
});

describe("background job route", () => {
  it("is closed to anyone without the secret and never runs work for a guess", async () => {
    const guest = await get("/api/jobs/run");
    // 404 when no secret is configured, 401 when it is: never 200, never 500.
    expect([401, 404]).toContain(guest.response.status);

    const wrong = await fetch(new URL("/api/jobs/run", process.env.SMOKE_BASE_URL), {
      method: "POST",
      headers: { Authorization: "Bearer definitely-not-the-secret" },
      redirect: "manual",
    });
    expect([401, 404]).toContain(wrong.status);
  });
});

describe("AI draft progress stream", () => {
  it("is closed to guests: 401, never an open event stream", async () => {
    const guest = await get(
      "/api/posts/draft-status?batch=123e4567-e89b-42d3-a456-426614174000"
    );
    expect(guest.response.status).toBe(401);
    expect(guest.response.headers.get("content-type") ?? "").not.toContain(
      "text/event-stream"
    );
  });
});

describe("post photo upload", () => {
  it("is closed to guests: 401 before the body is read, nothing is hosted", async () => {
    const response = await fetch(`${base}/api/posts/image`, {
      method: "POST",
      body: new FormData(),
      redirect: "manual",
    });
    expect(response.status).toBe(401);
  });
});

describe("review-request short link", () => {
  it("unknown token returns 404 without leaking signed-in UI", async () => {
    const { response, body } = await get("/r/smoke-missing-token-xyz");

    expect(response.status).toBe(404);
    expect(body).not.toContain("Sign out");
    expect(body.toLowerCase()).toContain("not found");
  });
});

describe("enquiry public page", () => {
  it("unknown token returns 404 without leaking signed-in UI", async () => {
    const { response, body } = await get("/c/smoke-missing-token-xyz");

    expect(response.status).toBe(404);
    expect(body).not.toContain("Sign out");
  });

  it("unknown WhatsApp click path returns 404, never 500", async () => {
    const { response } = await get("/c/smoke-missing-token-xyz/wa");
    expect(response.status).toBe(404);
  });
});

describe("unknown routes", () => {
  it("returns a real 404, not a 500", async () => {
    const { response } = await get("/this-route-does-not-exist-smoke");

    expect(response.status).toBe(404);
  });
});
