import { GET } from "@/app/api/local-intel/basemap/[key]/route";
import { UserRole } from "@/server/auth/roles";
import { getSessionUser } from "@/server/auth/session";
import { getBasemap } from "@/server/local-intel";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/server/auth/session", () => ({ getSessionUser: jest.fn() }));
jest.mock("@/server/local-intel", () => ({ ...jest.requireActual("@/server/local-intel"), getBasemap: jest.fn() }));

const session = getSessionUser as jest.MockedFunction<typeof getSessionUser>;
const stored = getBasemap as jest.MockedFunction<typeof getBasemap>;

const KEY = "v1-z13-s512-x100.00-y200.00";
const call = (key = KEY) => GET(new Request(`http://localhost/api/local-intel/basemap/${key}`), { params: Promise.resolve({ key }) });
const as = (role: string) => session.mockResolvedValue({ role } as Awaited<ReturnType<typeof getSessionUser>>);

describe("GET /api/local-intel/basemap/[key]", () => {
  beforeEach(() => {
    session.mockReset();
    stored.mockReset();
    stored.mockResolvedValue({ key: KEY, svg: "<svg>map</svg>", attribution: "© OpenStreetMap", attributionUrl: "https://www.openstreetmap.org/copyright" });
  });

  it("refuses a visitor who is not signed in, never cached, and reads nothing", async () => {
    session.mockResolvedValue(null);
    const response = await call();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(stored).not.toHaveBeenCalled();
  });

  it("refuses a signed-in user who is not an owner or agency", async () => {
    as(UserRole.ADMIN);
    const response = await call();
    expect(response.status).toBe(403);
    expect(stored).not.toHaveBeenCalled();
  });

  it.each(["", "../../etc/passwd", "v1-z13-s512-x1.00-y2.00/..", "v1-z13-s512-x1.00-y2.00' OR 1=1", "x".repeat(300)])("refuses the key %p before it reaches the database", async (key) => {
    as(UserRole.OWNER);
    const response = await call(key);
    expect(response.status).toBe(404);
    expect(stored).not.toHaveBeenCalled();
  });

  it("says not found for a picture that was never drawn", async () => {
    as(UserRole.OWNER);
    stored.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
  });

  it("serves a stored picture to an owner, scoped to this app", async () => {
    as(UserRole.OWNER);
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<svg>map</svg>");
    expect(stored).toHaveBeenCalledWith(expect.anything(), "foundnearby", KEY);
  });

  it("serves it to an agency user too", async () => {
    as(UserRole.AGENCY);
    expect((await call()).status).toBe(200);
  });

  it("sends it as an image only: sandboxed, no scripts, no type guessing, cached for a year", async () => {
    as(UserRole.OWNER);
    const { headers } = await call();
    expect(headers.get("Content-Type")).toBe("image/svg+xml; charset=utf-8");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    const csp = headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("sandbox");
    expect(csp).not.toContain("script-src");
    expect(headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
  });
});
