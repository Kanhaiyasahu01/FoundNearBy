import { needsReviewAskNudge } from "@/server/reputation/ask-nudge-model";
import { isPublicHttpsUrl, reviewShareUrl } from "@/server/reputation/url-helpers";

const weekStart = new Date("2026-11-23T00:00:00.000Z");
const base = { ready: true, weekStart, lastSentAt: null, lastClickedAt: null };

describe("needsReviewAskNudge: the weekly reminder", () => {
  it("reminds when nothing was asked this week", () => {
    expect(needsReviewAskNudge(base)).toBe(true);
    expect(needsReviewAskNudge({ ...base, lastSentAt: new Date("2026-11-20T10:00:00.000Z") })).toBe(true);
  });

  it("stops once the owner asked, or the link or QR was opened, this week; it returns next week", () => {
    expect(needsReviewAskNudge({ ...base, lastSentAt: new Date("2026-11-24T10:00:00.000Z") })).toBe(false);
    expect(needsReviewAskNudge({ ...base, lastClickedAt: new Date("2026-11-23T00:00:00.000Z") })).toBe(false);
    const nextWeek = new Date("2026-11-30T00:00:00.000Z");
    expect(needsReviewAskNudge({ ...base, weekStart: nextWeek, lastSentAt: new Date("2026-11-24T10:00:00.000Z") })).toBe(true);
  });

  it("says nothing for a listing that is not verified or has no review link yet", () => {
    expect(needsReviewAskNudge({ ...base, ready: false })).toBe(false);
  });
});

describe("reviewShareUrl: never send customers to localhost", () => {
  const google = "https://search.google.com/local/writereview?placeid=ChIJabc";

  it("uses Google's review page directly while the app is on localhost or plain http", () => {
    expect(reviewShareUrl({ shortUrl: "http://localhost:3000/r/abc", googleReviewUrl: google })).toBe(google);
    expect(reviewShareUrl({ shortUrl: "http://192.168.1.5:3000/r/abc", googleReviewUrl: google })).toBe(google);
    expect(reviewShareUrl({ shortUrl: "https://localhost:3000/r/abc", googleReviewUrl: google })).toBe(google);
  });

  it("uses the short link (which counts opens, then opens Google) on a public https address", () => {
    expect(reviewShareUrl({ shortUrl: "https://app.foundnearby.example/r/abc", googleReviewUrl: google })).toBe("https://app.foundnearby.example/r/abc");
  });

  it("is null when Google has no review page for the listing yet", () => {
    expect(reviewShareUrl({ shortUrl: "https://app.foundnearby.example/r/abc", googleReviewUrl: null })).toBeNull();
  });

  it("recognises public addresses", () => {
    expect(isPublicHttpsUrl("https://example.com/r/1")).toBe(true);
    expect(isPublicHttpsUrl("http://example.com/r/1")).toBe(false);
    expect(isPublicHttpsUrl("https://10.0.0.4/r/1")).toBe(false);
    expect(isPublicHttpsUrl("not a url")).toBe(false);
  });
});
