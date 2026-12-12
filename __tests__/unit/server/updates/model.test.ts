import {
  buildUpdate,
  describeChange,
  plural,
  type UpdateInput,
} from "@/server/updates/model";

const urls = { open: "https://app.example.com/actions", reports: "https://app.example.com/tools/reports", verify: "https://business.google.com/locations" };

function input(overrides: Partial<UpdateInput> = {}): UpdateInput {
  return {
    kind: "weekly",
    businessName: "Green Leaf Center",
    periodLabel: "16 to 22 Nov 2026",
    listingVerified: true,
    done: { replies: 3, posts: 1, photos: 2, profile: 0 },
    waitingForOwner: 0,
    performance: {
      calls: { value: 12, previous: 9 },
      directions: { value: 40, previous: 40 },
      websiteClicks: { value: 5, previous: 8 },
    },
    reviews: { newCount: 3, average: 4.667, previousAverage: 4.2, unreplied: 0, lowUnreplied: 0 },
    score: { value: 82, change: 3 },
    phrases: null,
    urls,
    ...overrides,
  };
}

const section = (view: ReturnType<typeof buildUpdate>, id: string) => view.sections.find((s) => s.id === id);

describe("small helpers", () => {
  it("pluralises and describes a change against the period before", () => {
    expect(plural(1, "review")).toBe("1 review");
    expect(plural(3, "review")).toBe("3 reviews");
    expect(describeChange(12, 9, "week")).toEqual({ text: "up 3 on the week before", tone: "up" });
    expect(describeChange(5, 8, "month")).toEqual({ text: "down 3 on the month before", tone: "down" });
    expect(describeChange(4, 4, "week")?.tone).toBe("flat");
    expect(describeChange(4, null, "week")).toBeNull();
  });
});

describe("buildUpdate: the weekly update", () => {
  it("says what was done, in plain counted lines, and puts the count in the subject", () => {
    const view = buildUpdate(input());
    expect(view.subject).toBe("Green Leaf Center: 6 things done on your Google profile this week");
    const done = section(view, "done");
    expect(done?.type === "list" && done.items).toEqual(["Replied to 3 reviews", "Published 1 post", "Added 2 photos"]);
    expect(view.headline).toBe("Your week on Google");
  });

  it("says plainly when nothing was sent, instead of an empty list", () => {
    const view = buildUpdate(input({ done: { replies: 0, posts: 0, photos: 0, profile: 0 } }));
    const done = section(view, "done");
    expect(done?.type === "list" && done.items).toEqual(["Nothing was sent to Google this week."]);
    expect(view.subject).toBe("Green Leaf Center: your Google profile this week");
  });

  it("shows customers' actions with the change against the week before", () => {
    const view = buildUpdate(input());
    const numbers = section(view, "numbers");
    expect(numbers?.type).toBe("rows");
    if (numbers?.type !== "rows") return;
    expect(numbers.rows.map((r) => `${r.label}=${r.value}`)).toEqual(["Phone calls=12", "Direction requests=40", "Website clicks=5"]);
    expect(numbers.rows[0].change?.tone).toBe("up");
    expect(numbers.rows[1].change?.tone).toBe("flat");
    expect(numbers.rows[2].change?.tone).toBe("down");
  });

  it("never invents numbers when Google has not shared them", () => {
    const view = buildUpdate(input({ performance: null }));
    const numbers = section(view, "numbers");
    expect(numbers?.type).toBe("text");
    expect(numbers?.type === "text" && numbers.text).toMatch(/has not shared your numbers/);
  });

  it("reports reviews, and calls out low-star reviews that wait for the owner", () => {
    const view = buildUpdate(input({ reviews: { newCount: 2, average: 4, previousAverage: null, unreplied: 3, lowUnreplied: 1 } }));
    const reviews = section(view, "reviews");
    expect(reviews?.type === "list" && reviews.items).toEqual([
      "2 new reviews, averaging 4.0 stars",
      "1 review of 1 to 3 stars still needs your reply",
      "3 reviews in all have no reply yet",
    ]);
  });

  it("says every review has a reply, says nothing about reviews that were never synced, and notes a quiet week", () => {
    const quiet = buildUpdate(input({ reviews: { newCount: 0, average: null, previousAverage: null, unreplied: 0, lowUnreplied: 0 } }));
    const items = section(quiet, "reviews");
    expect(items?.type === "list" && items.items).toEqual(["No new reviews this week", "Every review has a reply"]);
    expect(section(buildUpdate(input({ reviews: null })), "reviews")).toBeUndefined();
  });

  it("shows the score with its change, and waiting drafts with the approve button", () => {
    const view = buildUpdate(input({ waitingForOwner: 2 }));
    expect(section(view, "score")?.type === "text" && (section(view, "score") as { text: string }).text).toBe("82 out of 100, up 3 over the last week.");
    expect((section(view, "waiting") as { text: string }).text).toMatch(/2 items are ready for your OK/);
    expect(view.cta).toEqual({ label: "Open FoundNearBy to approve", url: urls.open });
    expect(view.preheader).toMatch(/2 items waiting/);
  });

  it("without waiting drafts, the button just opens the app", () => {
    expect(buildUpdate(input()).cta).toEqual({ label: "Open FoundNearBy", url: urls.open });
    expect(section(buildUpdate(input()), "waiting")).toBeUndefined();
  });
});

describe("buildUpdate: the monthly report", () => {
  it("leads with the month, links to the full report, and lists the top search phrases", () => {
    const view = buildUpdate(
      input({
        kind: "monthly",
        periodLabel: "October 2026",
        phrases: [
          { keyword: "pharmacy", label: "480 people" },
          { keyword: "chemist near me", label: "fewer than 15 people" },
        ],
      })
    );
    expect(view.subject).toBe("Green Leaf Center: your Google profile report for October 2026");
    expect(view.headline).toBe("Your October 2026 report");
    expect(view.cta).toEqual({ label: "See the full report", url: urls.reports });
    const phrases = section(view, "phrases");
    expect(phrases?.type === "rows" && phrases.rows.map((r) => `${r.label}: ${r.value}`)).toEqual(["pharmacy: 480 people", "chemist near me: fewer than 15 people"]);
    // Comparisons name the month, not the week.
    const numbers = section(view, "numbers");
    expect(numbers?.type === "rows" && numbers.rows[0].change?.text).toMatch(/month before/);
  });

  it("leaves out the phrases block when there are none", () => {
    expect(section(buildUpdate(input({ kind: "monthly", phrases: null })), "phrases")).toBeUndefined();
  });
});

describe("buildUpdate: an unverified listing", () => {
  it("still sends a short note on how to verify, with no Google numbers and no claims of work", () => {
    const view = buildUpdate(input({ listingVerified: false, waitingForOwner: 4 }));
    expect(view.subject).toBe("Green Leaf Center: verify your Google profile");
    expect(view.sections).toHaveLength(1);
    expect(view.sections[0].id).toBe("verify");
    expect(view.cta).toEqual({ label: "Verify on Google", url: urls.verify });
  });
});
