import {
  GOOGLE_LISTINGS_URL,
  googleSearchUrl,
  withGoogleSearchLinks,
  type HomeScoreModel,
  type HomeTask,
} from "@/server/optimization/home-model";

const task = (id: string, fixKind: HomeTask["fixKind"], extra: Partial<HomeTask> = {}): HomeTask => ({
  id,
  title: id,
  detail: "d",
  fix: "f",
  fixKind,
  severity: "medium",
  gain: 2,
  label: "Fix on Google",
  href: GOOGLE_LISTINGS_URL,
  external: true,
  overdue: false,
  ...extra,
});

const model = (tasks: HomeTask[]): HomeScoreModel => ({ state: "scored", score: 60, change: null, tasks, potentialGain: 10 });

describe("googleSearchUrl", () => {
  it("searches the business name with its city", () => {
    expect(googleSearchUrl({ name: "Sunrise Medical Store", city: "Jogipur" })).toBe(
      "https://www.google.com/search?q=Sunrise%20Medical%20Store%20Jogipur"
    );
  });

  it("does not repeat a city the name already carries (any case)", () => {
    expect(googleSearchUrl({ name: "Sunrise Medical Store Jogipur", city: "jogipur" })).toBe(
      "https://www.google.com/search?q=Sunrise%20Medical%20Store%20Jogipur"
    );
  });

  it("uses the name alone with no city, and escapes characters that would break the link", () => {
    expect(googleSearchUrl({ name: "  Raj & Sons  " })).toBe("https://www.google.com/search?q=Raj%20%26%20Sons");
    expect(googleSearchUrl({ name: "A", city: "" })).toBe("https://www.google.com/search?q=A");
  });
});

describe("withGoogleSearchLinks", () => {
  const url = "https://www.google.com/search?q=Sunrise";

  it("points the 'edit on Google' tasks at the business's search result", () => {
    const linked = withGoogleSearchLinks(model([task("hours", "edit_on_google"), task("description_length", "write_description")]), url);
    expect(linked.tasks.map((t) => t.href)).toEqual([url, url]);
  });

  it("leaves verification, in-app fixes and a waiting draft alone", () => {
    const tasks = [
      task("verified", "verify_on_google"),
      task("services", "add_services", { href: "/tools/business", external: false }),
      task("description_exists", "write_description", { href: "/actions/act1?queue=1", external: false }),
    ];
    expect(withGoogleSearchLinks(model(tasks), url).tasks).toEqual(tasks);
  });

  it("changes nothing when there is no search link", () => {
    const m = model([task("hours", "edit_on_google")]);
    expect(withGoogleSearchLinks(m, null)).toBe(m);
    expect(withGoogleSearchLinks(m, undefined)).toBe(m);
  });
});
