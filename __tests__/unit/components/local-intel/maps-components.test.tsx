/**
 * @jest-environment jsdom
 */
import { render, screen, within } from "@testing-library/react";
import { CompetitorsCard } from "@/components/local-intel/competitors-card";
import { BAND_CLASS, RankLegend } from "@/components/local-intel/rank-legend";
import { RankStat } from "@/components/local-intel/rank-stat";

describe("RankStat", () => {
  it("takes the colour of its band, as a pin does, and always prints the number", () => {
    const { rerender } = render(<RankStat label="Average position" value="2.67" band="top" />);
    expect(screen.getByText("2.67").closest("div")?.className).toContain("bg-emerald-600");
    rerender(<RankStat label="Average position" value="7" band="good" />);
    expect(screen.getByText("7").closest("div")?.className).toContain("bg-amber-400");
    rerender(<RankStat label="Average position" value="13.44" band="deep" />);
    expect(screen.getByText("13.44").closest("div")?.className).toContain("bg-red-600");
    rerender(<RankStat label="Average position" value="21" band="not_found" />);
    expect(screen.getByText("21").closest("div")?.className).toContain("bg-neutral-900");
  });

  it("stays a plain tile with no band, and shows a note when given", () => {
    render(<RankStat label="In the top 3" value="22%" note="↑ 3 places better than last scan" />);
    expect(screen.getByText("22%").closest("div")?.className).toContain("bg-paper-deep");
    expect(screen.getByText("↑ 3 places better than last scan")).toBeTruthy();
  });
});

describe("RankLegend", () => {
  it("lists every colour with its range, the way a leading competitor does, with not found as 20+", () => {
    render(<RankLegend />);
    const key = screen.getByLabelText("Colour key");
    expect(within(key).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["1–3", "4–10", "11–20", "20+ (not found)", "No result"]);
  });

  it("uses green for the top 3, amber, red, and black for not found", () => {
    expect(BAND_CLASS.top).toContain("emerald");
    expect(BAND_CLASS.good).toContain("amber");
    expect(BAND_CLASS.deep).toContain("red");
    expect(BAND_CLASS.not_found).toContain("neutral-900");
  });
});

describe("CompetitorsCard", () => {
  const row = {
    placeId: "rival-aaaaaa",
    mapsUrl: "https://www.google.com/maps/search/?api=1&query=Google&query_place_id=rival-aaaaaa",
    name: null,
    shortId: "aaaaaa",
    beatsYouAt: 4,
    scoredPoints: 9,
    appearances: 7,
    averageRank: 1.5,
    bestRank: 1,
    rating: 4.5,
    reviewCount: 120,
    category: "Pharmacy",
  };

  it("lists competitors with how often each beats you, and a short id when no name is stored", () => {
    render(<CompetitorsCard rows={[row]} namesStored={false} partial={false} />);
    expect(screen.getByText(/Competitor …aaaaaa/)).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
    expect(screen.getByText(/of 9 points/)).toBeTruthy();
    expect(screen.getByText(/4.5★/)).toBeTruthy();
    expect(screen.getByText(/names are not stored yet/i)).toBeTruthy();
  });

  it("links each competitor to Google Maps in a new tab, safely, so the owner can see who it is", () => {
    render(<CompetitorsCard rows={[row]} namesStored={false} partial={false} />);
    const link = screen.getByRole("link", { name: "See this business on Google Maps" });
    expect(link.getAttribute("href")).toBe(row.mapsUrl);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("shows the name and hides the storage note when names are kept", () => {
    render(<CompetitorsCard rows={[{ ...row, name: "Rival A" }]} namesStored partial={false} />);
    expect(screen.getByText(/Rival A/)).toBeTruthy();
    expect(screen.queryByText(/names are not stored yet/i)).toBeNull();
  });

  it("says when the scan is partial", () => {
    render(<CompetitorsCard rows={[row]} namesStored partial />);
    expect(screen.getByText(/this scan is partial/)).toBeTruthy();
  });

  it("explains an empty result instead of showing a blank card", () => {
    render(<CompetitorsCard rows={[]} namesStored partial={false} />);
    expect(screen.getByText(/No competitors to show/)).toBeTruthy();
  });
});
