import { GbpApiError, GbpAuthError } from "@/server/channels/gbp/errors";
import {
  buildLocationPatch,
  buildServiceItems,
  createGbpRestClient,
} from "@/server/channels/gbp/wire/client";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeClient(fetchImpl: jest.Mock) {
  return createGbpRestClient({
    accountManagementRoot: "https://api.gbpsandbox.com",
    businessInformationRoot: "https://api.gbpsandbox.com",
    myBusinessRoot: "https://api.gbpsandbox.com",
    performanceRoot: "https://api.gbpsandbox.com",
    getBearerToken: async () => "sk_sandbox_test",
    fetchImpl: fetchImpl as unknown as typeof fetch,
    retryDelayMs: 0,
  });
}

describe("createGbpRestClient", () => {
  it("lists accounts then locations with a readMask and the bearer token", async () => {
    const fetchImpl = jest.fn(async (input: URL | string) => {
      const url = new URL(input.toString());
      if (url.pathname === "/v1/accounts") {
        return json({ accounts: [{ name: "accounts/1" }] });
      }
      return json({ locations: [{ name: "locations/9", title: "Shop" }] });
    });

    const locations = await makeClient(fetchImpl).listLocations();

    expect(locations).toHaveLength(1);
    expect(locations[0]).toMatchObject({
      resourceName: "locations/9",
      accountName: "accounts/1",
      title: "Shop",
    });

    const locationCall = new URL(fetchImpl.mock.calls[1][0].toString());
    expect(locationCall.pathname).toBe("/v1/accounts/1/locations");
    expect(locationCall.searchParams.get("readMask")).toContain("storefrontAddress");
    const init = (fetchImpl.mock.calls[1] as unknown as [URL, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer sk_sandbox_test"
    );
  });

  it("follows nextPageToken but stays bounded", async () => {
    const fetchImpl = jest.fn(async (input: URL | string) => {
      const url = new URL(input.toString());
      if (url.pathname === "/v1/accounts") {
        return json({ accounts: [{ name: "accounts/1" }] });
      }
      return json({
        locations: [{ name: "locations/1" }],
        nextPageToken: "more",
      });
    });

    const locations = await makeClient(fetchImpl).listLocations();
    // 1 accounts call + at most 3 location pages.
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(locations).toHaveLength(3);
  });

  it("retries a 503 and then succeeds", async () => {
    let calls = 0;
    const fetchImpl = jest.fn(async () => {
      calls += 1;
      return calls === 1 ? json({}, 503) : json({ accounts: [] });
    });

    await expect(makeClient(fetchImpl).listLocations()).resolves.toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("gives up after repeated 429s with an API error", async () => {
    const fetchImpl = jest.fn(async () => json({}, 429));
    await expect(makeClient(fetchImpl).listLocations()).rejects.toBeInstanceOf(
      GbpApiError
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  describe("creating posts and photos (POST)", () => {
    const parent = "accounts/1/locations/9";

    it("does not retry a 5xx, because Google may already have created it", async () => {
      const fetchImpl = jest.fn(async () => json({}, 503));
      await expect(
        makeClient(fetchImpl).createLocalPost(parent, { summary: "Hello" })
      ).rejects.toBeInstanceOf(GbpApiError);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("does not retry a network failure or timeout", async () => {
      const fetchImpl = jest.fn(async () => {
        throw new Error("socket hang up");
      });
      await expect(
        makeClient(fetchImpl).createMedia(parent, {
          mediaFormat: "PHOTO",
          sourceUrl: "https://example.com/a.jpg",
        })
      ).rejects.toThrow(/may or may not have been created/);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("still retries a 429, which Google rejects before doing anything", async () => {
      let calls = 0;
      const fetchImpl = jest.fn(async () => {
        calls += 1;
        return calls === 1
          ? json({}, 429)
          : json({
              name: `${parent}/localPosts/p1`,
              summary: "Hello",
              topicType: "STANDARD",
              state: "LIVE",
            });
      });
      await makeClient(fetchImpl).createLocalPost(parent, { summary: "Hello" });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });
  });

  it("does not retry auth failures", async () => {
    const fetchImpl = jest.fn(async () => json({}, 401));
    await expect(makeClient(fetchImpl).listLocations()).rejects.toBeInstanceOf(
      GbpAuthError
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed responses and unsafe resource names", async () => {
    const badShape = jest.fn(async () => json({ accounts: "nope" }));
    await expect(makeClient(badShape).listLocations()).rejects.toBeInstanceOf(
      GbpApiError
    );

    const badName = jest.fn(async () =>
      json({ accounts: [{ name: "accounts/1/../../admin" }] })
    );
    await expect(makeClient(badName).listLocations()).rejects.toBeInstanceOf(
      GbpApiError
    );
  });

  it("surfaces the API message on a 400", async () => {
    const fetchImpl = jest.fn(async () =>
      json({ error: { message: "Bad readMask" } }, 400)
    );
    await expect(makeClient(fetchImpl).listLocations()).rejects.toMatchObject({
      message: "Bad readMask",
      status: 400,
    });
  });
});

describe("buildLocationPatch", () => {
  it("maps each domain field to Google's updateMask path and body", () => {
    expect(
      buildLocationPatch({
        description: "d",
        websiteUri: "https://x.example",
        primaryPhone: "+91 1",
      })
    ).toEqual({
      updateMask: "profile.description,websiteUri,phoneNumbers",
      body: {
        profile: { description: "d" },
        websiteUri: "https://x.example",
        phoneNumbers: { primaryPhone: "+91 1" },
      },
    });
  });

  it("masks the whole phone block and keeps the existing additional numbers", () => {
    expect(buildLocationPatch({ primaryPhone: "+91 1" }, ["+91 2", "+91 3"])).toEqual({
      updateMask: "phoneNumbers",
      body: { phoneNumbers: { primaryPhone: "+91 1", additionalPhones: ["+91 2", "+91 3"] } },
    });
    // Never the sub-path: real Google answers 400 to `phoneNumbers.primaryPhone` alone.
    expect(buildLocationPatch({ primaryPhone: "+91 1" }).updateMask).not.toContain(".");
  });

  it("writes the whole category block, never the primary or additional half alone", () => {
    expect(
      buildLocationPatch({
        categories: {
          primaryId: "categories/gcid:pharmacy",
          additionalIds: ["categories/gcid:medical_center", "categories/gcid:pharmacy"],
        },
      })
    ).toEqual({
      updateMask: "categories",
      body: {
        categories: {
          primaryCategory: { name: "categories/gcid:pharmacy" },
          // The primary is not repeated among the additional ones.
          additionalCategories: [{ name: "categories/gcid:medical_center" }],
        },
      },
    });
  });

  it("refuses a malformed category id and more than nine additional categories", () => {
    expect(() =>
      buildLocationPatch({ categories: { primaryId: "pharmacy", additionalIds: [] } })
    ).toThrow(GbpApiError);
    expect(() =>
      buildLocationPatch({
        categories: {
          primaryId: "categories/gcid:a",
          additionalIds: Array.from({ length: 10 }, (_, i) => `categories/gcid:x${i}`),
        },
      })
    ).toThrow(GbpApiError);
  });

  it("only masks the fields present, and refuses an empty patch", () => {
    expect(buildLocationPatch({ websiteUri: "https://x.example" }).updateMask).toBe("websiteUri");
    expect(() => buildLocationPatch({})).toThrow(GbpApiError);
  });
});

describe("createGbpRestClient.updateLocation", () => {
  it("PATCHes locations/{id} (account prefix dropped) with mask, body and bearer token", async () => {
    const fetchImpl = jest.fn(async () => json({ name: "locations/9" }));

    await makeClient(fetchImpl).updateLocation("accounts/1/locations/9", {
      description: "New text",
    });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(init.method).toBe("PATCH");
    expect(url.pathname).toBe("/v1/locations/9");
    expect(url.searchParams.get("updateMask")).toBe("profile.description");
    expect(JSON.parse(String(init.body))).toEqual({ profile: { description: "New text" } });
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk_sandbox_test");
  });

  it("reads the current phone block first and re-sends additional numbers on a phone change", async () => {
    const fetchImpl = jest.fn(async (_url: URL, init?: RequestInit) =>
      init?.method === "GET"
        ? json({ phoneNumbers: { primaryPhone: "old", additionalPhones: ["+91 2"] } })
        : json({ name: "locations/9" })
    );

    await makeClient(fetchImpl).updateLocation("locations/9", { primaryPhone: "+91 1" });

    const [readUrl, readInit] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(readInit.method).toBe("GET");
    expect(readUrl.searchParams.get("readMask")).toBe("phoneNumbers");
    const [patchUrl, patchInit] = fetchImpl.mock.calls[1] as unknown as [URL, RequestInit];
    expect(patchInit.method).toBe("PATCH");
    expect(patchUrl.searchParams.get("updateMask")).toBe("phoneNumbers");
    expect(JSON.parse(String(patchInit.body))).toEqual({
      phoneNumbers: { primaryPhone: "+91 1", additionalPhones: ["+91 2"] },
    });
  });

  it("does not read first when no phone changes", async () => {
    const fetchImpl = jest.fn(async () => json({ name: "locations/9" }));
    await makeClient(fetchImpl).updateLocation("locations/9", { websiteUri: "https://x.example" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects a resource name that could escape the path, before any request", async () => {
    const fetchImpl = jest.fn(async () => json({}));
    await expect(
      makeClient(fetchImpl).updateLocation("../accounts", { description: "x" })
    ).rejects.toBeInstanceOf(GbpApiError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("retries a busy backend then succeeds, and surfaces auth failures without retrying", async () => {
    const busy = jest
      .fn()
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ name: "locations/9" }));
    await makeClient(busy).updateLocation("locations/9", { websiteUri: "https://x.example" });
    expect(busy).toHaveBeenCalledTimes(2);

    const denied = jest.fn(async () => json({}, 403));
    await expect(
      makeClient(denied).updateLocation("locations/9", { websiteUri: "https://x.example" })
    ).rejects.toBeInstanceOf(GbpAuthError);
    expect(denied).toHaveBeenCalledTimes(1);
  });

  it("treats an unreadable success body as an error, never as an applied write", async () => {
    const fetchImpl = jest.fn(async () => json({ unexpected: true }));
    await expect(
      makeClient(fetchImpl).updateLocation("locations/9", { websiteUri: "https://x.example" })
    ).rejects.toBeInstanceOf(GbpApiError);
  });
});

describe("createGbpRestClient.listReviews / replyToReview", () => {
  it("lists reviews under the resolved accounts/.../locations/... parent", async () => {
    const fetchImpl = jest.fn(async (input: URL | string) => {
      const url = new URL(input.toString());
      if (url.pathname === "/v1/accounts") {
        return json({ accounts: [{ name: "accounts/1" }] });
      }
      if (url.pathname === "/v1/accounts/1/locations") {
        return json({ locations: [{ name: "locations/9", title: "Shop" }] });
      }
      if (url.pathname === "/v4/accounts/1/locations/9/reviews") {
        return json({
          reviews: [
            {
              name: "accounts/1/locations/9/reviews/r1",
              reviewId: "r1",
              starRating: "FIVE",
              comment: "Great!",
              reviewer: { displayName: "Asha" },
            },
          ],
        });
      }
      return json({});
    });

    const reviews = await makeClient(fetchImpl).listReviews("locations/9");
    expect(reviews).toEqual([
      expect.objectContaining({
        name: "accounts/1/locations/9/reviews/r1",
        reviewId: "r1",
        starRating: 5,
        comment: "Great!",
        reviewerDisplayName: "Asha",
        replyComment: null,
      }),
    ]);
  });

  it("PUTs a reply comment and rejects an empty or unsafe review name", async () => {
    const fetchImpl = jest.fn(async () =>
      json({ comment: "Thanks!", updateTime: "2026-01-01T00:00:00Z" })
    );
    await makeClient(fetchImpl).replyToReview(
      "accounts/1/locations/9/reviews/r1",
      "  Thanks!  "
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(init.method).toBe("PUT");
    expect(url.pathname).toBe("/v4/accounts/1/locations/9/reviews/r1/reply");
    expect(JSON.parse(String(init.body))).toEqual({ comment: "Thanks!" });

    await expect(
      makeClient(jest.fn()).replyToReview("accounts/1/locations/9/reviews/r1", "   ")
    ).rejects.toBeInstanceOf(GbpApiError);
    await expect(
      makeClient(jest.fn()).replyToReview("../reviews/x", "hi")
    ).rejects.toBeInstanceOf(GbpApiError);
  });

  it("DELETEs a review reply and rejects an unsafe review name", async () => {
    const fetchImpl = jest.fn(async () => json({}));
    await makeClient(fetchImpl).deleteReviewReply(
      "accounts/1/locations/9/reviews/r1"
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(init.method).toBe("DELETE");
    expect(url.pathname).toBe("/v4/accounts/1/locations/9/reviews/r1/reply");

    await expect(
      makeClient(jest.fn()).deleteReviewReply("../reviews/x")
    ).rejects.toBeInstanceOf(GbpApiError);
  });
});

describe("createGbpRestClient.getPerformance", () => {
  it("sums daily metrics from fetchMultiDailyMetricsTimeSeries", async () => {
    const fetchImpl = jest.fn(async (input: URL | string) => {
      const url = new URL(input.toString());
      expect(url.pathname).toBe(
        "/v1/locations/9:fetchMultiDailyMetricsTimeSeries"
      );
      expect(url.searchParams.getAll("dailyMetrics")).toContain("CALL_CLICKS");
      return json({
        multiDailyMetricTimeSeries: [
          {
            dailyMetricTimeSeries: [
              {
                dailyMetric: "CALL_CLICKS",
                timeSeries: {
                  datedValues: [{ value: "2" }, { value: "3" }],
                },
              },
              {
                dailyMetric: "WEBSITE_CLICKS",
                timeSeries: { datedValues: [{ value: "1" }] },
              },
            ],
          },
        ],
      });
    });

    const snapshot = await makeClient(fetchImpl).getPerformance(
      "locations/9",
      {
        startDate: { year: 2026, month: 1, day: 1 },
        endDate: { year: 2026, month: 1, day: 28 },
      },
      ["CALL_CLICKS", "WEBSITE_CLICKS"]
    );

    expect(snapshot.metrics).toEqual([
      { metric: "CALL_CLICKS", total: 5 },
      { metric: "WEBSITE_CLICKS", total: 1 },
    ]);
  });
});

describe("createGbpRestClient booking and ordering links", () => {
  function placeClient(fetchImpl: jest.Mock, withRoot = true) {
    return createGbpRestClient({
      accountManagementRoot: "https://api.gbpsandbox.com",
      businessInformationRoot: "https://api.gbpsandbox.com",
      myBusinessRoot: "https://api.gbpsandbox.com",
      performanceRoot: "https://api.gbpsandbox.com",
      ...(withRoot ? { placeActionsRoot: "https://places.example.com" } : {}),
      getBearerToken: async () => "tok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      retryDelayMs: 0,
    });
  }

  it("asks which link types the location is offered, filtered by the location, and reads the names", async () => {
    const fetchImpl = jest.fn(async () =>
      json({
        placeActionTypeMetadata: [
          { placeActionType: "APPOINTMENT", displayName: "Book an appointment" },
          { placeActionType: "SOLOPRENEUR_APPOINTMENT", displayName: "Partner" },
        ],
      })
    );
    const types = await placeClient(fetchImpl).listPlaceActionTypes("locations/9");
    const [url] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.origin).toBe("https://places.example.com");
    expect(url.pathname).toBe("/v1/placeActionTypeMetadata");
    expect(url.searchParams.get("filter")).toBe("location=locations/9");
    // A type we do not model is left out, never guessed.
    expect(types).toEqual([{ placeActionType: "APPOINTMENT", displayName: "Book an appointment" }]);
  });

  it("returns an empty list when Google offers the location nothing", async () => {
    const fetchImpl = jest.fn(async () => json({}));
    expect(await placeClient(fetchImpl).listPlaceActionTypes("locations/9")).toEqual([]);
    expect(await placeClient(fetchImpl).listPlaceActionLinks("locations/9")).toEqual([]);
  });

  it("lists links across pages, drops disabled ones and unknown types, and maps the flags", async () => {
    let calls = 0;
    const fetchImpl = jest.fn(async () => {
      calls += 1;
      return calls === 1
        ? json({
            placeActionLinks: [
              { name: "locations/9/placeActionLinks/1", uri: "https://a.example.com", placeActionType: "APPOINTMENT", isPreferred: true, isEditable: true, providerType: "MERCHANT" },
              { name: "locations/9/placeActionLinks/2", uri: "https://b.example.com", placeActionType: "APPOINTMENT", isDisabled: true },
            ],
            nextPageToken: "n2",
          })
        : json({
            placeActionLinks: [
              { name: "locations/9/placeActionLinks/3", uri: "https://c.example.com", placeActionType: "FOOD_ORDERING", providerType: "AGGREGATOR_3P" },
              { name: "locations/9/placeActionLinks/4", uri: "https://d.example.com", placeActionType: "MYSTERY" },
            ],
          });
    });
    const links = await placeClient(fetchImpl).listPlaceActionLinks("locations/9");
    expect(links.map((l) => l.name)).toEqual(["locations/9/placeActionLinks/1", "locations/9/placeActionLinks/3"]);
    expect(links[0]).toMatchObject({ isPreferred: true, isEditable: true, providerType: "MERCHANT" });
    expect(links[1]).toMatchObject({ isPreferred: false, isEditable: false, providerType: "AGGREGATOR_3P" });
    const [second] = fetchImpl.mock.calls[1] as unknown as [URL, RequestInit];
    expect(second.searchParams.get("pageToken")).toBe("n2");
  });

  it("creates a link with the type, the address and the preferred flag, and reads it back", async () => {
    const fetchImpl = jest.fn(async () =>
      json({ name: "locations/9/placeActionLinks/5", uri: "https://book.example.com/a", placeActionType: "APPOINTMENT", isPreferred: true, isEditable: true, providerType: "MERCHANT" })
    );
    const created = await placeClient(fetchImpl).createPlaceActionLink("locations/9", {
      placeActionType: "APPOINTMENT",
      uri: " https://book.example.com/a ",
      isPreferred: true,
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toBe("/v1/locations/9/placeActionLinks");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ uri: "https://book.example.com/a", placeActionType: "APPOINTMENT", isPreferred: true });
    expect(created).toMatchObject({ name: "locations/9/placeActionLinks/5", placeActionType: "APPOINTMENT", isPreferred: true });
  });

  it("does not retry a create after a server error, because Google may already have added it", async () => {
    const fetchImpl = jest.fn(async () => json({}, 503));
    await expect(
      placeClient(fetchImpl).createPlaceActionLink("locations/9", { placeActionType: "APPOINTMENT", uri: "https://book.example.com", isPreferred: false })
    ).rejects.toBeInstanceOf(GbpApiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("refuses an unsafe address or location name before any request, and a backend with no Place Actions root", async () => {
    const none = jest.fn();
    await expect(
      placeClient(none).createPlaceActionLink("locations/9", { placeActionType: "APPOINTMENT", uri: "http://book.example.com", isPreferred: false })
    ).rejects.toBeInstanceOf(GbpApiError);
    await expect(placeClient(none).listPlaceActionLinks("locations/9/../x")).rejects.toBeInstanceOf(GbpApiError);
    await expect(placeClient(none, false).listPlaceActionTypes("locations/9")).rejects.toThrow(/no place actions/);
    expect(none).not.toHaveBeenCalled();
  });
});

describe("createGbpRestClient search keywords", () => {
  const range = { startMonth: { year: 2026, month: 8 }, endMonth: { year: 2026, month: 10 } };

  it("asks the Performance API for the month range and reads exact counts and ceilings", async () => {
    const fetchImpl = jest.fn(async () =>
      json({
        searchKeywordsCounts: [
          { searchKeyword: "pharmacy", insightsValue: { value: "480" } },
          { searchKeyword: "chemist near me", insightsValue: { threshold: "15" } },
          { searchKeyword: "  ", insightsValue: { value: "9" } },
          { searchKeyword: "no value" },
        ],
      })
    );
    const result = await makeClient(fetchImpl).getSearchKeywords("locations/9", range);

    const [url] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toBe("/v1/locations/9/searchkeywords/impressions/monthly");
    expect(url.searchParams.get("monthlyRange.start_month.year")).toBe("2026");
    expect(url.searchParams.get("monthlyRange.start_month.month")).toBe("8");
    expect(url.searchParams.get("monthlyRange.end_month.year")).toBe("2026");
    expect(url.searchParams.get("monthlyRange.end_month.month")).toBe("10");
    expect(url.searchParams.get("pageSize")).toBe("100");
    expect(result.keywords).toEqual([
      { keyword: "pharmacy", count: 480, belowThreshold: null },
      { keyword: "chemist near me", count: null, belowThreshold: 15 },
    ]);
  });

  it("follows the page token until there is no more", async () => {
    let calls = 0;
    const fetchImpl = jest.fn(async () => {
      calls += 1;
      return calls === 1
        ? json({ searchKeywordsCounts: [{ searchKeyword: "a", insightsValue: { value: "5" } }], nextPageToken: "next" })
        : json({ searchKeywordsCounts: [{ searchKeyword: "b", insightsValue: { value: "3" } }] });
    });
    const result = await makeClient(fetchImpl).getSearchKeywords("locations/9", range);
    expect(result.keywords.map((k) => k.keyword)).toEqual(["a", "b"]);
    const [second] = fetchImpl.mock.calls[1] as unknown as [URL, RequestInit];
    expect(second.searchParams.get("pageToken")).toBe("next");
  });

  it("returns an empty list when Google has no phrases, and refuses an unsafe location name", async () => {
    const fetchImpl = jest.fn(async () => json({}));
    expect((await makeClient(fetchImpl).getSearchKeywords("locations/9", range)).keywords).toEqual([]);
    const none = jest.fn();
    await expect(makeClient(none).getSearchKeywords("locations/9/../admin", range)).rejects.toBeInstanceOf(GbpApiError);
    expect(none).not.toHaveBeenCalled();
  });
});

describe("createGbpRestClient local post photos", () => {
  const postName = "accounts/1/locations/9/localPosts/p1";

  it("sends the photo as media[].sourceUrl and maps it back", async () => {
    const fetchImpl = jest.fn(async () =>
      json({
        name: postName,
        summary: "New menu",
        state: "LIVE",
        media: [
          { mediaFormat: "PHOTO", googleUrl: "https://lh3.googleusercontent.com/x" },
        ],
      })
    );
    const post = await makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
      summary: "New menu",
      imageUrl: " https://res.cloudinary.com/demo/image/upload/a.jpg ",
    });

    const [, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(JSON.parse(String(init.body)).media).toEqual([
      {
        mediaFormat: "PHOTO",
        sourceUrl: "https://res.cloudinary.com/demo/image/upload/a.jpg",
      },
    ]);
    // Google re-hosts the photo, so read-back reports its URL.
    expect(post.imageUrl).toBe("https://lh3.googleusercontent.com/x");
  });

  it.each([
    ["BOOK", { actionType: "BOOK", url: "https://example.com/book" }],
    ["ORDER", { actionType: "ORDER", url: "https://example.com/book" }],
    ["SHOP", { actionType: "SHOP", url: "https://example.com/book" }],
    ["SIGN_UP", { actionType: "SIGN_UP", url: "https://example.com/book" }],
    ["LEARN_MORE", { actionType: "LEARN_MORE", url: "https://example.com/book" }],
  ] as const)("sends a %s button with its link and reads the type back", async (type, expected) => {
    const fetchImpl = jest.fn(async () =>
      json({ name: postName, summary: "Hi", callToAction: { actionType: type, url: "https://example.com/book" } })
    );
    const post = await makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
      summary: "Hi",
      callToActionType: type,
      callToActionUrl: "https://example.com/book",
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(JSON.parse(String(init.body)).callToAction).toEqual(expected);
    expect(post.callToActionType).toBe(type);
  });

  it("sends a Call button with no link at all, even when one is given", async () => {
    const fetchImpl = jest.fn(async () => json({ name: postName, summary: "Hi", callToAction: { actionType: "CALL" } }));
    await makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
      summary: "Hi",
      callToActionType: "CALL",
      callToActionUrl: "https://example.com",
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(JSON.parse(String(init.body)).callToAction).toEqual({ actionType: "CALL" });
  });

  it("still sends a link alone as Learn more, for posts stored before there were choices", async () => {
    const fetchImpl = jest.fn(async () => json({ name: postName, summary: "Hi" }));
    await makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
      summary: "Hi",
      callToActionUrl: "https://example.com",
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(JSON.parse(String(init.body)).callToAction).toEqual({ actionType: "LEARN_MORE", url: "https://example.com" });
  });

  it("sends no button on an offer post (Google ignores it), and refuses a link button with no link", async () => {
    const fetchImpl = jest.fn(async () => json({ name: postName, summary: "Hi", topicType: "OFFER" }));
    await makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
      summary: "Hi",
      topicType: "OFFER",
      callToActionType: "CALL",
      event: { title: "Sale", startDate: "2026-11-20", startTime: null, endDate: "2026-11-22", endTime: null },
      offer: { couponCode: null, redeemUrl: null, terms: null },
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(JSON.parse(String(init.body))).not.toHaveProperty("callToAction");

    const none = jest.fn();
    await expect(
      makeClient(none).createLocalPost("accounts/1/locations/9", { summary: "Hi", callToActionType: "BOOK" })
    ).rejects.toBeInstanceOf(GbpApiError);
    expect(none).not.toHaveBeenCalled();
  });

  it("sends no media for a text-only post and reads back null", async () => {
    const fetchImpl = jest.fn(async () => json({ name: postName, summary: "Hi" }));
    const post = await makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
      summary: "Hi",
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(JSON.parse(String(init.body))).not.toHaveProperty("media");
    expect(post.imageUrl).toBeNull();
  });

  it("refuses a non-https photo before any request", async () => {
    const fetchImpl = jest.fn();
    await expect(
      makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
        summary: "Hi",
        imageUrl: "http://example.com/a.jpg",
      })
    ).rejects.toBeInstanceOf(GbpApiError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("createGbpRestClient offer and event posts", () => {
  const postName = "accounts/1/locations/9/localPosts/p2";
  const event = {
    title: "Diwali sale",
    startDate: "2026-11-20",
    startTime: "18:00",
    endDate: "2026-11-22",
    endTime: null,
  };

  it("sends an offer with event dates and offer details as Google shapes them", async () => {
    const fetchImpl = jest.fn(async () =>
      json({
        name: postName,
        summary: "10% off",
        topicType: "OFFER",
        event: {
          title: "Diwali sale",
          schedule: {
            startDate: { year: 2026, month: 11, day: 20 },
            startTime: { hours: 18, minutes: 0 },
            endDate: { year: 2026, month: 11, day: 22 },
          },
        },
        offer: { couponCode: "DIWALI10" },
      })
    );
    const post = await makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
      summary: "10% off",
      topicType: "OFFER",
      event,
      offer: { couponCode: "DIWALI10", redeemUrl: null, terms: "Dine-in only" },
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.topicType).toBe("OFFER");
    expect(body.event).toEqual({
      title: "Diwali sale",
      schedule: {
        startDate: { year: 2026, month: 11, day: 20 },
        startTime: { hours: 18, minutes: 0 },
        endDate: { year: 2026, month: 11, day: 22 },
      },
    });
    expect(body.offer).toEqual({ couponCode: "DIWALI10", termsConditions: "Dine-in only" });
    expect(post.topicType).toBe("OFFER");
    expect(post.event).toMatchObject({ title: "Diwali sale", startDate: "2026-11-20", startTime: "18:00" });
    expect(post.offer?.couponCode).toBe("DIWALI10");
  });

  it("refuses an event or offer without a title and dates before any request", async () => {
    const fetchImpl = jest.fn();
    await expect(
      makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", {
        summary: "x",
        topicType: "EVENT",
      })
    ).rejects.toBeInstanceOf(GbpApiError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends no event or offer for a plain post", async () => {
    const fetchImpl = jest.fn(async () => json({ name: postName, summary: "Hi" }));
    await makeClient(fetchImpl).createLocalPost("accounts/1/locations/9", { summary: "Hi" });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body).not.toHaveProperty("event");
    expect(body).not.toHaveProperty("offer");
  });
});

describe("createGbpRestClient.searchCategories", () => {
  const options = { regionCode: "IN", languageCode: "en" };

  it("searches by display name with the parameters Google requires and maps ids", async () => {
    const fetchImpl = jest.fn(async () =>
      json({
        categories: [
          { name: "categories/gcid:pharmacy", displayName: "Pharmacy" },
          { name: "not-a-category", displayName: "Bad id is dropped" },
          { displayName: "No id is dropped" },
        ],
      })
    );

    const result = await makeClient(fetchImpl).searchCategories(" pharm ", options);

    const [url] = fetchImpl.mock.calls[0] as unknown as [URL];
    expect(url.pathname).toBe("/v1/categories");
    expect(url.searchParams.get("regionCode")).toBe("IN");
    expect(url.searchParams.get("languageCode")).toBe("en");
    expect(url.searchParams.get("view")).toBe("BASIC");
    expect(url.searchParams.get("filter")).toBe("displayName=pharm");
    expect(url.searchParams.get("pageSize")).toBe("20");
    expect(result).toEqual([{ id: "categories/gcid:pharmacy", displayName: "Pharmacy" }]);
  });

  it("refuses a too-short or unsafe query and a bad locale, before any request", async () => {
    const fetchImpl = jest.fn(async () => json({}));
    const client = makeClient(fetchImpl);
    await expect(client.searchCategories("a", options)).rejects.toThrow(GbpApiError);
    await expect(client.searchCategories("a&view=FULL", options)).rejects.toThrow(GbpApiError);
    await expect(
      client.searchCategories("pharmacy", { regionCode: "india", languageCode: "en" })
    ).rejects.toThrow(GbpApiError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("buildServiceItems (the whole list, existing items untouched)", () => {
  const structured = {
    structuredServiceItem: { serviceTypeId: "job_type_id:braces", description: "Braces." },
    price: { currencyCode: "INR", units: "25000" },
  };
  const freeForm = {
    freeFormServiceItem: {
      category: "categories/gcid:dentist",
      label: { displayName: "Night emergency", languageCode: "en", description: "Late." },
    },
    futureField: { kept: true },
  };
  const primary = "categories/gcid:dentist";

  it("keeps every existing item exactly as Google sent it and appends the new ones", () => {
    const { items, added } = buildServiceItems(
      [structured, freeForm],
      primary,
      [{ name: "Root canal", description: "Pain-free." }]
    );

    expect(added).toBe(1);
    // Same objects, same order: price, language, unknown keys all survive.
    expect(items[0]).toBe(structured);
    expect(items[1]).toBe(freeForm);
    expect(items[2]).toEqual({
      freeFormServiceItem: {
        category: primary,
        label: { displayName: "Root canal", description: "Pain-free." },
      },
    });
  });

  it("skips names already on the listing or predefined for the category, ignoring case", () => {
    const { items, added } = buildServiceItems(
      [freeForm],
      primary,
      [
        { name: "night EMERGENCY" },
        { name: "braces" },
        { name: "Whitening" },
        { name: "whitening" },
      ],
      ["Braces"]
    );

    expect(added).toBe(1);
    expect(items).toHaveLength(2);
  });

  it("adds nothing (and says so) when every name is a duplicate", () => {
    expect(buildServiceItems([freeForm], primary, [{ name: "Night Emergency" }]).added).toBe(0);
  });

  it("refuses a missing main category, an empty or over-long name or description, and too many at once", () => {
    expect(() => buildServiceItems([], "", [{ name: "x" }])).toThrow(GbpApiError);
    expect(() => buildServiceItems([], primary, [{ name: "  " }])).toThrow(GbpApiError);
    expect(() => buildServiceItems([], primary, [{ name: "n".repeat(141) }])).toThrow(GbpApiError);
    expect(() =>
      buildServiceItems([], primary, [{ name: "ok", description: "d".repeat(251) }])
    ).toThrow(GbpApiError);
    expect(() =>
      buildServiceItems(
        [],
        primary,
        Array.from({ length: 31 }, (_, i) => ({ name: `s${i}` }))
      )
    ).toThrow(GbpApiError);
  });
});

describe("createGbpRestClient.updateLocation (services)", () => {
  const read = {
    serviceItems: [{ structuredServiceItem: { serviceTypeId: "t" }, price: { units: "1" } }],
    categories: { primaryCategory: { name: "categories/gcid:dentist", serviceTypes: [] } },
  };

  it("reads the current list first, then PATCHes the WHOLE list with the serviceItems mask", async () => {
    const fetchImpl = jest.fn(async (_url: URL, init?: RequestInit) =>
      init?.method === "GET" ? json(read) : json({ name: "locations/9" })
    );

    await makeClient(fetchImpl).updateLocation("locations/9", {
      addServices: [{ name: "Root canal" }],
    });

    // First Google is asked what it published itself, then the owner's list is read.
    const [updatedUrl] = fetchImpl.mock.calls[0] as unknown as [URL];
    expect(updatedUrl.pathname).toMatch(/:getGoogleUpdated$/);
    const [readUrl] = fetchImpl.mock.calls[1] as unknown as [URL];
    expect(readUrl.searchParams.get("readMask")).toBe("serviceItems,categories");
    const [patchUrl, patchInit] = fetchImpl.mock.calls[2] as unknown as [URL, RequestInit];
    expect(patchUrl.searchParams.get("updateMask")).toBe("serviceItems");
    const sent = JSON.parse(String(patchInit.body)).serviceItems;
    expect(sent).toHaveLength(2);
    expect(sent[0]).toEqual(read.serviceItems[0]);
  });

  it("refuses to write the list while Google has service updates the owner has not reviewed", async () => {
    const fetchImpl = jest.fn(async (url: URL, init?: RequestInit) =>
      url.pathname.endsWith(":getGoogleUpdated")
        ? json({ diffMask: "metadata,serviceItems" })
        : init?.method === "GET"
          ? json(read)
          : json({ name: "locations/9" })
    );

    await expect(
      makeClient(fetchImpl).updateLocation("locations/9", { addServices: [{ name: "Root canal" }] })
    ).rejects.toThrow(/not reviewed/);
    // Nothing was written.
    expect(fetchImpl.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  });

  it("fails closed when the Google-updated check itself fails", async () => {
    const fetchImpl = jest.fn(async (url: URL, init?: RequestInit) =>
      url.pathname.endsWith(":getGoogleUpdated")
        ? json({ error: { message: "boom" } }, 400)
        : init?.method === "GET"
          ? json(read)
          : json({ name: "locations/9" })
    );

    await expect(
      makeClient(fetchImpl).updateLocation("locations/9", { addServices: [{ name: "Root canal" }] })
    ).rejects.toThrow();
    expect(fetchImpl.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  });

  it("sends nothing at all when every requested service is already there", async () => {
    const fetchImpl = jest.fn(async () =>
      json({
        serviceItems: [
          { freeFormServiceItem: { category: "categories/gcid:dentist", label: { displayName: "Root canal" } } },
        ],
        categories: read.categories,
      })
    );

    await makeClient(fetchImpl).updateLocation("locations/9", {
      addServices: [{ name: "root canal" }],
    });

    // The Google-updated check and the list read; no write.
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
