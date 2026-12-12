import { checkWebsite } from "@/server/audit/website-check";

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

describe("checkWebsite", () => {
  it("rejects invalid and non-http URLs without fetching", async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as typeof fetch;

    await expect(checkWebsite("not a url")).resolves.toMatchObject({
      ok: false,
      error: "Invalid website URL",
    });
    await expect(checkWebsite("ftp://example.com")).resolves.toMatchObject({
      ok: false,
      error: "Website must be http or https",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "http://localhost/admin",
    "http://127.0.0.1/",
    "http://10.0.0.5/",
    "http://192.168.1.1/",
    "http://172.16.0.1/",
    "http://169.254.169.254/latest/meta-data",
    "http://metadata.google.internal/",
  ])("blocks private or metadata host %s (SSRF guard)", async (url) => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as typeof fetch;

    await expect(checkWebsite(url)).resolves.toMatchObject({
      ok: false,
      error: "Website host is not publicly reachable",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports reachability, https and a page title from a public host", async () => {
    global.fetch = jest.fn(async () =>
      new Response("<html><title>Sharma Salon</title></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      })
    ) as typeof fetch;

    await expect(checkWebsite("https://sharma.example/")).resolves.toEqual({
      ok: true,
      https: true,
      status: 200,
      title: "Sharma Salon",
      error: null,
    });
  });

  it("keeps scoring honest when the site returns an error status", async () => {
    global.fetch = jest.fn(async () =>
      new Response("gone", {
        status: 404,
        headers: { "content-type": "text/plain" },
      })
    ) as typeof fetch;

    await expect(checkWebsite("https://sharma.example/missing")).resolves.toMatchObject({
      ok: false,
      https: true,
      status: 404,
      error: "Website returned HTTP 404",
    });
  });

  it("surfaces a network failure without throwing", async () => {
    global.fetch = jest.fn(async () => {
      throw new Error("connect ETIMEDOUT");
    }) as typeof fetch;

    await expect(checkWebsite("https://sharma.example/")).resolves.toMatchObject({
      ok: false,
      https: true,
      status: null,
      title: null,
      error: "connect ETIMEDOUT",
    });
  });
});
