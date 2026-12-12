import Link from "next/link";
import { BAND_CLASS, RankLegend } from "@/components/local-intel/rank-legend";
import { cn } from "@/lib/utils";
import { HEAT_MAP_VIEW, TILE_SIZE, fitHeatMapView, pinPosition, pixelDistance, scaleBar, tileUrl, type MapView } from "@/server/local-intel";
import type { ImageMap, MapBase, TileMap } from "@/server/local-intel-app/map-config";
import type { GridCell } from "@/server/local-intel-app/view-model";

/** The side of the square the map maths works in. The picture scales to the width of its card. */
const VIEW_SIZE = HEAT_MAP_VIEW.size;
const MIN_PIN_PX = 16;
const MAX_PIN_PX = 56;
const PIN_FILL_OF_GAP = 0.82;
const PIN_TEXT_OF_PIN = 0.44;
/** Rings on the plain background, as shares of the grid's half-width. */
const RING_SHARES = [1 / 3, 2 / 3, 1];
/** Faint map-paper lines across the plain background, per side. They are decoration, not streets. */
const GRID_LINES = 8;
/** The business is named on the map only up to this grid size; a bigger grid has no room under its pin. */
const NAME_MAX_GRID = 7;

type RankMapProps = {
  cells: GridCell[][];
  keyword: string;
  /** What sits behind the pins: provider tiles, our own stored picture of the area, or the plain schematic background. */
  base: MapBase;
  /** The area's name (for example the city), shown on the plain background. Nothing is shown when it is not known. */
  areaName?: string | null;
  /** The business's name, shown under its pin on our own picture and on the plain background (grids up to 7 x 7). */
  businessName?: string | null;
  selected?: { row: number; col: number } | null;
  /** Pins link to "who ranks here". Off for the small before and after maps. */
  interactive?: boolean;
  /** Show the colour key and the caption. Off for the small before and after maps. */
  showKey?: boolean;
};

/** Real map pictures behind the pins, placed by plain maths. A plain <img>: the provider's policy asks for exactly that. */
function TileLayer({ view, tiles }: { view: MapView; tiles: TileMap }) {
  return (
    <>
      {view.tiles.map((tile) => (
        // Not next/image: the tiles must come straight from the provider with the browser's own Referer, and must not be
        // proxied or cached by our server.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${tile.z}/${tile.x}/${tile.y}/${tile.left}`}
          src={tileUrl(tiles.urlTemplate, tile)}
          alt=""
          decoding="async"
          draggable={false}
          className="absolute max-w-none select-none"
          style={{
            left: `${(tile.left / VIEW_SIZE) * 100}%`,
            top: `${(tile.top / VIEW_SIZE) * 100}%`,
            width: `${(TILE_SIZE / VIEW_SIZE) * 100}%`,
            height: `${(TILE_SIZE / VIEW_SIZE) * 100}%`,
          }}
        />
      ))}
      <a
        href={tiles.attributionUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute right-0 bottom-0 bg-white/85 px-1.5 py-0.5 text-[10px] text-neutral-700"
      >
        {tiles.attribution}
      </a>
    </>
  );
}

/**
 * Our own picture of the area, drawn once from open map data and served as one plain image. It is drawn for exactly this view, so it
 * lines up under the pins. The credit is shown on every map that uses it. It stays in the light colours in dark mode, like any map.
 */
function ImageLayer({ base }: { base: ImageMap }) {
  return (
    <>
      {/* A plain <img>: it is an SVG from our own route, already sized to the view, so there is nothing for next/image to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={base.src} alt="" decoding="async" draggable={false} className="absolute inset-0 size-full max-w-none select-none" />
      <a
        href={base.attributionUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute right-0 bottom-0 bg-white/85 px-1.5 py-0.5 text-[10px] text-neutral-700"
      >
        {base.attribution}
      </a>
    </>
  );
}

/** The business named under its own pin, the way a map labels a place. */
function BusinessLabel({ name, centre, pinPct }: { name: string; centre: { leftPct: number; topPct: number }; pinPct: number }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute max-w-[46%] -translate-x-1/2 truncate text-center text-[11px] leading-tight font-bold text-neutral-900 [text-shadow:0_0_3px_#eef1e9,0_0_3px_#eef1e9,0_0_6px_#eef1e9]"
      style={{ left: `${centre.leftPct}%`, top: `calc(${centre.topPct + pinPct / 2}% + 6px)` }}
    >
      {name}
    </span>
  );
}

/**
 * The plain background: soft distance rings around your business, a compass, a scale and the area name. It needs no provider and
 * cannot fail, and it says plainly that it is a schematic, not a street map. The pins sit on it at their real positions.
 */
function PlainLayer({
  view,
  centre,
  halfSpanPct,
  latitude,
  areaName,
}: {
  view: MapView;
  centre: { leftPct: number; topPct: number };
  halfSpanPct: number;
  latitude: number;
  areaName: string | null;
}) {
  const bar = scaleBar(view, latitude);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 text-brand-muted">
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgb(120 135 120 / 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgb(120 135 120 / 0.16) 1px, transparent 1px)",
          backgroundSize: `${100 / GRID_LINES}% ${100 / GRID_LINES}%`,
        }}
      />
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" preserveAspectRatio="none">
        <line x1={centre.leftPct} y1={0} x2={centre.leftPct} y2={100} stroke="currentColor" strokeOpacity={0.18} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={0} y1={centre.topPct} x2={100} y2={centre.topPct} stroke="currentColor" strokeOpacity={0.18} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {RING_SHARES.map((share) => (
          <circle
            key={share}
            cx={centre.leftPct}
            cy={centre.topPct}
            r={halfSpanPct * share}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.3}
            strokeWidth={1}
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {areaName ? (
        <span className="absolute top-2 left-2 max-w-[60%] truncate rounded-full bg-card/90 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-sm">
          {areaName}
        </span>
      ) : null}
      <span className="absolute top-2 right-2 flex size-7 flex-col items-center justify-center rounded-full bg-card/90 text-[10px] leading-none font-bold text-ink shadow-sm">
        N<span className="text-[9px]">↑</span>
      </span>
      <div className="absolute bottom-2 left-2">
        <div className="h-1.5 border-x-2 border-b-2 border-current" style={{ width: `${bar.widthPct}%`, minWidth: "1.5rem" }} />
        <span className="text-[10px] font-semibold">{bar.label}</span>
      </div>
      <span className="absolute right-2 bottom-2 text-[10px]">Schematic view</span>
    </div>
  );
}

/**
 * The heat map, the way a leading competitor draws it: a numbered, colour-coded pin at every search point, with the pin at the centre (your
 * business) outlined. The pins sit at their real positions on whichever background is chosen (see `resolveMapBase`), so changing
 * the provider never changes the pins. No script runs in the browser; each pin is a link that opens who ranks at that point. Pins
 * are sized to the gap between neighbours so a big grid never overlaps itself.
 */
export function RankMap({ cells, keyword, base, areaName = null, businessName = null, selected = null, interactive = true, showKey = true }: RankMapProps) {
  const flat = cells.flat();
  if (flat.length === 0) return null;
  const size = cells.length;
  const view = fitHeatMapView(flat);
  const gap = cells[0] && cells[0].length > 1 ? pixelDistance(view, cells[0][0], cells[0][1]) : MAX_PIN_PX;
  const pinPx = Math.max(MIN_PIN_PX, Math.min(MAX_PIN_PX, gap * PIN_FILL_OF_GAP));
  const pinPct = (pinPx / VIEW_SIZE) * 100;
  const middle = (size - 1) / 2;
  const centreCell = cells[Math.floor(middle)]?.[Math.floor(middle)] ?? flat[0];
  const centre = pinPosition(view, centreCell);
  const halfSpanPct = Math.max(
    ...flat.map((cell) => {
      const at = pinPosition(view, cell);
      return Math.max(Math.abs(at.leftPct - centre.leftPct), Math.abs(at.topPct - centre.topPct));
    }),
  );

  return (
    <figure>
      <div
        role="group"
        aria-label={`Map ranking for ${keyword}`}
        className={cn(
          "relative aspect-square w-full overflow-hidden rounded-2xl border border-line bg-paper-deep",
          base.kind === "plain" && "bg-[#eef1e9] dark:bg-[#1d2420]",
          base.kind === "image" && "bg-[#f2efe9]",
        )}
        style={{ containerType: "inline-size" }}
      >
        {base.kind === "tiles" ? (
          <TileLayer view={view} tiles={base} />
        ) : base.kind === "image" ? (
          <ImageLayer base={base} />
        ) : (
          <PlainLayer view={view} centre={centre} halfSpanPct={halfSpanPct} latitude={centreCell.lat} areaName={areaName} />
        )}
        {base.kind !== "tiles" && businessName && size <= NAME_MAX_GRID ? <BusinessLabel name={businessName} centre={centre} pinPct={pinPct} /> : null}

        {flat.map((cell) => {
          const pos = pinPosition(view, cell);
          const isCentre = cell.row === middle && cell.col === middle;
          const isSelected = selected?.row === cell.row && selected?.col === cell.col;
          const className = cn(
            "absolute flex aspect-square -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-bold tabular-nums shadow ring-2 ring-white/90",
            BAND_CLASS[cell.band],
            isCentre && "outline outline-2 outline-offset-2 outline-black",
            isSelected && "z-10 scale-110 ring-4 ring-black",
          );
          const style = { left: `${pos.leftPct}%`, top: `${pos.topPct}%`, width: `${pinPct}%`, fontSize: `${pinPct * PIN_TEXT_OF_PIN}cqw` };
          return interactive ? (
            <Link
              key={`${cell.row}-${cell.col}`}
              href={`/tools/maps?keyword=${encodeURIComponent(keyword)}&point=${cell.row}-${cell.col}#point`}
              scroll={false}
              aria-label={cell.description}
              title={cell.description}
              className={cn(className, "transition active:scale-95")}
              style={style}
            >
              {cell.label}
            </Link>
          ) : (
            <span key={`${cell.row}-${cell.col}`} role="img" aria-label={cell.description} className={className} style={style}>
              {cell.label}
            </span>
          );
        })}
      </div>
      {showKey ? (
        <figcaption>
          <RankLegend />
          <p className="mt-2 text-xs text-brand-muted">The outlined pin is your business. North is at the top. Tap a pin to see who ranks there.</p>
        </figcaption>
      ) : null}
    </figure>
  );
}
