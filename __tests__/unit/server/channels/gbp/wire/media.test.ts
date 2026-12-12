import { createGbpRestClient } from "@/server/channels/gbp/wire/client";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeClient(fetchImpl: jest.Mock) {
  return createGbpRestClient({
    accountManagementRoot: "https://api.example.test",
    businessInformationRoot: "https://api.example.test",
    myBusinessRoot: "https://api.example.test",
    performanceRoot: "https://api.example.test",
    getBearerToken: async () => "token",
    fetchImpl: fetchImpl as unknown as typeof fetch,
    retryDelayMs: 0,
  });
}

const LOCATION = "accounts/1/locations/9";
const MEDIA = `${LOCATION}/media/m1`;
const sent = (fetchImpl: jest.Mock, call = 0) =>
  JSON.parse(String((fetchImpl.mock.calls[call] as unknown as [URL, RequestInit])[1].body));

describe("media on the real client: category and listing", () => {
  it("sends the chosen category, and ADDITIONAL when none is chosen", async () => {
    const fetchImpl = jest.fn(async () => json({ name: MEDIA, locationAssociation: { category: "EXTERIOR" } }));
    const client = makeClient(fetchImpl);

    const item = await client.createMedia(LOCATION, {
      mediaFormat: "PHOTO",
      sourceUrl: "https://cdn.example/a.jpg",
      category: "EXTERIOR",
      description: "Our shop front",
    });
    await client.createMedia(LOCATION, { mediaFormat: "PHOTO", sourceUrl: "https://cdn.example/b.jpg" });

    expect(sent(fetchImpl, 0)).toMatchObject({
      mediaFormat: "PHOTO",
      locationAssociation: { category: "EXTERIOR" },
      sourceUrl: "https://cdn.example/a.jpg",
      description: "Our shop front",
    });
    expect(sent(fetchImpl, 1).locationAssociation).toEqual({ category: "ADDITIONAL" });
    expect(item.category).toBe("EXTERIOR");
  });

  it("uploads a photo's bytes directly: start an upload, send the bytes, then create from the reference", async () => {
    const calls: { url: string; method?: string; body: unknown; contentType: string | null }[] = [];
    const fetchImpl = jest.fn(async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), method: init.method, body: init.body, contentType: new Headers(init.headers).get("content-type") });
      if (String(url).includes("media:startUpload")) return json({ resourceName: "AF1QipRef123" });
      if (String(url).includes("/upload/v1/media/")) return json({ resourceName: "AF1QipRef123" });
      return json({ name: MEDIA, locationAssociation: { category: "EXTERIOR" } });
    });
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    const item = await makeClient(fetchImpl).createMedia(LOCATION, { mediaFormat: "PHOTO", bytes, contentType: "image/jpeg", category: "EXTERIOR" });

    expect(calls).toHaveLength(3);
    expect(calls[0].url).toContain(`/v4/${LOCATION}/media:startUpload`);
    expect(calls[0].method).toBe("POST");
    expect(calls[1].url).toContain("/upload/v1/media/AF1QipRef123");
    expect(calls[1].url).toContain("upload_type=media");
    expect(calls[1].contentType).toBe("image/jpeg");
    expect(Buffer.isBuffer(calls[1].body)).toBe(true);
    expect(JSON.parse(String(calls[2].body))).toEqual({
      mediaFormat: "PHOTO",
      locationAssociation: { category: "EXTERIOR" },
      dataRef: { resourceName: "AF1QipRef123" },
    });
    expect(item.category).toBe("EXTERIOR");
  });

  it("stops when Google does not accept the photo's bytes, and creates nothing", async () => {
    const fetchImpl = jest.fn(async (url: URL) => {
      if (String(url).includes("media:startUpload")) return json({ resourceName: "ref" });
      return json({ error: { message: "Bad photo" } }, 400);
    });
    await expect(
      makeClient(fetchImpl).createMedia(LOCATION, { mediaFormat: "PHOTO", bytes: new Uint8Array([1, 2, 3]), contentType: "image/png" })
    ).rejects.toThrow(/Bad photo/);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("sends no description on a cover photo (Google allows one only on a non-cover photo)", async () => {
    const fetchImpl = jest.fn(async () => json({ name: MEDIA }));
    await makeClient(fetchImpl).createMedia(LOCATION, {
      mediaFormat: "PHOTO",
      sourceUrl: "https://cdn.example/cover.jpg",
      category: "COVER",
      description: "ignored",
    });
    expect(sent(fetchImpl)).toMatchObject({ locationAssociation: { category: "COVER" } });
    expect(sent(fetchImpl)).not.toHaveProperty("description");
  });

  it("reads each photo's category and whether Google attributes it, and Google's own total", async () => {
    const fetchImpl = jest.fn(async () =>
      json({
        mediaItems: [
          { name: `${LOCATION}/media/a`, googleUrl: "https://lh3.example/a", locationAssociation: { category: "COVER" } },
          { name: `${LOCATION}/media/profile`, locationAssociation: { category: "PROFILE" } },
          {
            name: `${LOCATION}/media/c`,
            locationAssociation: { category: "SOMETHING_NEW" },
            attribution: { profileName: "A customer", takedownUrl: "https://x" },
          },
          { name: `${LOCATION}/media/d` },
        ],
        totalMediaItemCount: 250,
      })
    );

    const list = await makeClient(fetchImpl).listMedia(LOCATION);

    expect(list.total).toBe(250);
    expect(list.items.map((i) => [i.category, i.hasAttribution])).toEqual([
      ["COVER", false],
      ["PROFILE", false],
      ["SOMETHING_NEW", true],
      [null, false],
    ]);
    // Names are never kept from the attribution block.
    expect(JSON.stringify(list.items)).not.toContain("A customer");
  });

  it("asks for Google's default page size and says so when the total is not given", async () => {
    const fetchImpl = jest.fn(async () => json({ mediaItems: [] }));

    const list = await makeClient(fetchImpl).listMedia(LOCATION);

    const url = new URL((fetchImpl.mock.calls[0] as unknown as [URL])[0].toString());
    expect(url.searchParams.get("pageSize")).toBe("100");
    expect(list).toEqual({ items: [], total: null });
  });
});
