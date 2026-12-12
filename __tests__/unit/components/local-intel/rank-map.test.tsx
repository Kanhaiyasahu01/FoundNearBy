/**
 * @jest-environment jsdom
 */
import { render, screen, within } from "@testing-library/react";
import { RankMap } from "@/components/local-intel/rank-map";
import { buildGrid } from "@/server/local-intel";
import type { ImageMap, PlainMap, TileMap } from "@/server/local-intel-app/map-config";
import type { GridCell } from "@/server/local-intel-app/view-model";
import { MARKET_IN } from "@tests/helpers/local-intel-fake/fixtures";

const tiles: TileMap = {
  kind: "tiles",
  urlTemplate: "https://tiles.example/{z}/{x}/{y}.png",
  attribution: "© OpenStreetMap contributors",
  attributionUrl: "https://www.openstreetmap.org/copyright",
};
const plain: PlainMap = { kind: "plain" };
const image: ImageMap = {
  kind: "image",
  src: "/api/local-intel/basemap/v1-z13-s512-x100.00-y200.00",
  attribution: "© OpenStreetMap",
  attributionUrl: "https://www.openstreetmap.org/copyright",
};

/** A 5 x 5 grid around Sunrise Medical Store's area, with the centre at rank 1 and the rest spread across the bands. */
function cells(): GridCell[][] {
  const points = buildGrid({ center: MARKET_IN.center, size: 5, radiusM: 5_000 });
  const rows: GridCell[][] = Array.from({ length: 5 }, () => []);
  for (const p of points) {
    const rank = p.row === 2 && p.col === 2 ? 1 : (p.row * 5 + p.col) % 4 === 0 ? null : 2 + ((p.row + p.col) % 14);
    const band = rank === null ? "not_found" : rank <= 3 ? "top" : rank <= 10 ? "good" : "deep";
    rows[p.row].push({ row: p.row, col: p.col, lat: p.lat, lng: p.lng, band, label: rank === null ? "20+" : String(rank), description: `Row ${p.row + 1}, column ${p.col + 1}: ${band}` });
  }
  return rows;
}

describe("RankMap", () => {
  it("draws real map tiles behind the pins, straight from the provider, with the credit shown", () => {
    const { container } = render(<RankMap cells={cells()} keyword="pharmacy near me" base={tiles} />);
    const images = [...container.querySelectorAll("img")];
    expect(images.length).toBeGreaterThanOrEqual(4);
    expect(images.length).toBeLessThanOrEqual(9);
    for (const img of images) {
      expect(img.getAttribute("src")).toMatch(/^https:\/\/tiles\.example\/\d+\/\d+\/\d+\.png$/);
      expect(img.getAttribute("alt")).toBe("");
      expect(img.getAttribute("referrerpolicy")).toBeNull();
    }
    const credit = screen.getByRole("link", { name: "© OpenStreetMap contributors" });
    expect(credit.getAttribute("href")).toBe("https://www.openstreetmap.org/copyright");
  });

  it("puts one numbered pin at every search point, and 20+ on the ones not found", () => {
    render(<RankMap cells={cells()} keyword="k" base={tiles} />);
    const group = screen.getByRole("group", { name: "Map ranking for k" });
    const pins = within(group).getAllByRole("link").filter((a) => a.getAttribute("href")?.includes("point="));
    expect(pins).toHaveLength(25);
    expect(pins.some((p) => p.textContent === "20+")).toBe(true);
    expect(pins.some((p) => p.textContent === "1")).toBe(true);
  });

  it("places pins by their real position, all inside the picture, with north at the top", () => {
    render(<RankMap cells={cells()} keyword="k" base={tiles} />);
    const pins = screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.includes("point="));
    const pos = (el: HTMLElement) => ({ left: parseFloat(el.style.left), top: parseFloat(el.style.top) });
    for (const pin of pins) {
      expect(pos(pin).left).toBeGreaterThan(0);
      expect(pos(pin).left).toBeLessThan(100);
      expect(pos(pin).top).toBeGreaterThan(0);
      expect(pos(pin).top).toBeLessThan(100);
    }
    const byHref = (needle: string) => pins.find((p) => p.getAttribute("href")?.includes(needle)) as HTMLElement;
    expect(pos(byHref("point=0-0")).top).toBeLessThan(pos(byHref("point=4-0")).top);
    expect(pos(byHref("point=0-0")).left).toBeLessThan(pos(byHref("point=0-4")).left);
    expect(pos(byHref("point=2-2")).left).toBeCloseTo(50, 0);
  });

  it("outlines the business's pin at the centre and marks the selected pin", () => {
    render(<RankMap cells={cells()} keyword="k" base={tiles} selected={{ row: 0, col: 1 }} />);
    const pins = screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.includes("point="));
    const centre = pins.find((p) => p.getAttribute("href")?.includes("point=2-2")) as HTMLElement;
    expect(centre.className).toContain("outline-black");
    expect(pins.filter((p) => p.className.includes("outline-black"))).toHaveLength(1);
    const selected = pins.find((p) => p.getAttribute("href")?.includes("point=0-1")) as HTMLElement;
    expect(selected.className).toContain("ring-black");
  });

  it("links each pin to who ranks there, keeping the keyword, and jumps to the answer", () => {
    render(<RankMap cells={cells()} keyword="pharmacy near me" base={tiles} />);
    const pin = screen.getAllByRole("link").find((a) => a.getAttribute("href")?.includes("point=2-2"));
    expect(pin?.getAttribute("href")).toBe("/tools/maps?keyword=pharmacy%20near%20me&point=2-2#point");
  });

  it("shows the colour key and the caption by default, and leaves them out for the small before and after maps", () => {
    const { rerender } = render(<RankMap cells={cells()} keyword="k" base={tiles} />);
    expect(screen.getByLabelText("Colour key")).toBeTruthy();
    expect(screen.getByText(/The outlined pin is your business/)).toBeTruthy();
    rerender(<RankMap cells={cells()} keyword="k" base={tiles} interactive={false} showKey={false} />);
    expect(screen.queryByLabelText("Colour key")).toBeNull();
    expect(screen.queryAllByRole("link").filter((a) => a.getAttribute("href")?.includes("point="))).toHaveLength(0);
    expect(screen.getAllByRole("img", { hidden: true }).length).toBeGreaterThanOrEqual(25);
  });

  it("sizes pins to the gap between neighbours, so a big grid never overlaps itself", () => {
    const small = render(<RankMap cells={cells()} keyword="k" base={tiles} />);
    const width = (el: HTMLElement) => parseFloat(el.style.width);
    const five = small.container.querySelector<HTMLElement>('a[href*="point=2-2"]');
    expect(width(five as HTMLElement)).toBeGreaterThan(5);
    small.unmount();

    const points = buildGrid({ center: MARKET_IN.center, size: 13, radiusM: 5_000 });
    const rows: GridCell[][] = Array.from({ length: 13 }, () => []);
    for (const p of points) rows[p.row].push({ row: p.row, col: p.col, lat: p.lat, lng: p.lng, band: "top", label: "1", description: "" });
    const big = render(<RankMap cells={rows} keyword="k" base={tiles} />);
    const thirteen = big.container.querySelector<HTMLElement>('a[href*="point=6-6"]');
    expect(width(thirteen as HTMLElement)).toBeLessThan(width(five as HTMLElement));
    expect(width(thirteen as HTMLElement)).toBeLessThan(100 / 13);
  });

  it("draws nothing for an empty grid", () => {
    const { container } = render(<RankMap cells={[]} keyword="k" base={tiles} />);
    expect(container.firstChild).toBeNull();
  });

  it("links the credit to the provider's own page", () => {
    render(<RankMap cells={cells()} keyword="k" base={{ ...tiles, attribution: "© MapTiler", attributionUrl: "https://provider.example/credits" }} />);
    expect(screen.getByRole("link", { name: "© MapTiler" }).getAttribute("href")).toBe("https://provider.example/credits");
  });
});

describe("RankMap on our own stored picture", () => {
  it("shows the picture as one plain image filling the map, with the credit linked, and no schematic decorations", () => {
    const { container } = render(<RankMap cells={cells()} keyword="k" base={image} areaName="Jogipur" />);
    const images = [...container.querySelectorAll("img")];
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute("src")).toBe(image.src);
    expect(images[0].getAttribute("alt")).toBe("");
    expect(images[0].className).toContain("inset-0");
    expect(screen.getByRole("link", { name: "© OpenStreetMap" }).getAttribute("href")).toBe("https://www.openstreetmap.org/copyright");
    expect(screen.queryByText("Schematic view")).toBeNull();
    expect(screen.queryByText("Jogipur")).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
  });

  it("puts the pins at exactly the same positions as on the plain background and on tiles", () => {
    const positions = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLElement>('a[href*="point="]')].map((a) => `${a.style.left}|${a.style.top}|${a.style.width}`);
    const onImage = render(<RankMap cells={cells()} keyword="k" base={image} />);
    const a = positions(onImage.container);
    onImage.unmount();
    const onPlain = render(<RankMap cells={cells()} keyword="k" base={plain} />);
    expect(positions(onPlain.container)).toEqual(a);
    onPlain.unmount();
    const onTiles = render(<RankMap cells={cells()} keyword="k" base={tiles} />);
    expect(positions(onTiles.container)).toEqual(a);
  });

  it("names the business under its pin, as the plain background does, but only on grids up to 7 x 7", () => {
    render(<RankMap cells={cells()} keyword="k" base={image} businessName="Sunrise Medical Store" />);
    expect(screen.getByText("Sunrise Medical Store")).toBeTruthy();
  });

  it("does not name the business on provider tiles, which carry their own labels", () => {
    render(<RankMap cells={cells()} keyword="k" base={tiles} businessName="Sunrise Medical Store" />);
    expect(screen.queryByText("Sunrise Medical Store")).toBeNull();
  });

  it("keeps every pin a working link", () => {
    render(<RankMap cells={cells()} keyword="pharmacy near me" base={image} />);
    const pin = screen.getAllByRole("link").find((link) => link.getAttribute("href")?.includes("point=2-2"));
    expect(pin?.getAttribute("href")).toBe("/tools/maps?keyword=pharmacy%20near%20me&point=2-2#point");
  });
});

describe("RankMap on the plain background", () => {
  it("loads no pictures and no provider, and shows the area name, a scale, a compass and what it is", () => {
    const { container } = render(<RankMap cells={cells()} keyword="k" base={plain} areaName="Jogipur" />);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(screen.getByText("Jogipur")).toBeTruthy();
    expect(screen.getByText(/^\d+(\.\d+)? (m|km)$/)).toBeTruthy();
    expect(screen.getByText("Schematic view")).toBeTruthy();
    expect(screen.queryByText("© OpenStreetMap contributors")).toBeNull();
  });

  it("draws the same pins at the same positions as on tiles, so swapping the background never moves them", () => {
    const onTiles = render(<RankMap cells={cells()} keyword="k" base={tiles} />);
    const positions = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLElement>('a[href*="point="]')].map((a) => `${a.style.left}|${a.style.top}|${a.style.width}|${a.textContent}`);
    const a = positions(onTiles.container);
    onTiles.unmount();
    const onPlain = render(<RankMap cells={cells()} keyword="k" base={plain} />);
    expect(positions(onPlain.container)).toEqual(a);
    expect(a).toHaveLength(25);
  });

  it("keeps every pin a working link with its spoken description", () => {
    render(<RankMap cells={cells()} keyword="pharmacy near me" base={plain} areaName="Jogipur" />);
    const pin = screen.getAllByRole("link").find((link) => link.getAttribute("href")?.includes("point=2-2"));
    expect(pin?.getAttribute("href")).toBe("/tools/maps?keyword=pharmacy%20near%20me&point=2-2#point");
    expect(pin?.getAttribute("aria-label")).toContain("Row 3, column 3");
  });

  it("names the business under its own pin, the way a map labels a place", () => {
    render(<RankMap cells={cells()} keyword="k" base={plain} areaName="Jogipur" businessName="Sunrise Medical Store" />);
    const name = screen.getByText("Sunrise Medical Store");
    expect(parseFloat(name.style.left)).toBeCloseTo(50, 0);
    const centre = screen.getAllByRole("link").find((a) => a.getAttribute("href")?.includes("point=2-2")) as HTMLElement;
    expect(name.style.top).toContain("calc(");
    expect(parseFloat(name.style.top.replace("calc(", ""))).toBeGreaterThan(parseFloat(centre.style.top));
  });

  it("leaves the business name off a big grid, where there is no room under the pin, and when it is not known", () => {
    const points = buildGrid({ center: MARKET_IN.center, size: 9, radiusM: 5_000 });
    const rows: GridCell[][] = Array.from({ length: 9 }, () => []);
    for (const p of points) rows[p.row].push({ row: p.row, col: p.col, lat: p.lat, lng: p.lng, band: "top", label: "1", description: "" });
    const big = render(<RankMap cells={rows} keyword="k" base={plain} businessName="Sunrise Medical Store" />);
    expect(screen.queryByText("Sunrise Medical Store")).toBeNull();
    big.unmount();
    render(<RankMap cells={cells()} keyword="k" base={plain} businessName={null} />);
    expect(screen.queryByText("Sunrise Medical Store")).toBeNull();
  });

  it("paints a map-style canvas with faint map-paper lines, not a card background", () => {
    const { container } = render(<RankMap cells={cells()} keyword="k" base={plain} />);
    expect(container.querySelector('[role="group"]')?.className).toContain("bg-[#eef1e9]");
    expect(container.querySelector<HTMLElement>('[aria-hidden="true"] div')?.style.backgroundImage).toContain("linear-gradient");
  });

  it("shows no area chip when the area is not known, and never an empty one", () => {
    render(<RankMap cells={cells()} keyword="k" base={plain} areaName={null} />);
    expect(screen.queryByText("Jogipur")).toBeNull();
    expect(screen.getByText("Schematic view")).toBeTruthy();
  });

  it("hides the decorations from screen readers, since the pins already say everything", () => {
    const { container } = render(<RankMap cells={cells()} keyword="k" base={plain} areaName="Jogipur" />);
    const decoration = container.querySelector("svg")?.parentElement;
    expect(decoration?.getAttribute("aria-hidden")).toBe("true");
  });
});
