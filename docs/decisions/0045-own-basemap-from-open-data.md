# 0045. Our own map behind the heat map, drawn from open data

**Status:** Accepted by the owner (2026-12-01, "we can go for B, but make sure we can use it commercially"). The production copy of the
map data is not set up yet (see Consequences).
**Date:** 2026-12-01

## Context

The heat map's pins are drawn at real positions, but the background was a map-style canvas with no roads or places, because we hold
no map data. The free public OpenStreetMap tile server is not for commercial use and was removed everywhere (owner, same day). Paid
tile providers work (one setting, already built) but cost money per month. Google's own map needs billing and its own rules.

OpenStreetMap's **data** is a different thing from its free tile **server**: the data may be used commercially with credit. So we can
draw our own map from it.

## Decision

1. Add a third background kind, **`image`**: a picture of the scan's area that we draw ourselves from open map data, store once,
   and serve as one plain image. Order of preference: a paid tile provider (when set), then our own picture, then the plain
   canvas. Nothing is ever fetched from a public free map server.
2. **Draw once per area, never per page view.** A server job reads the 6 to 9 small map tiles the view needs, paints an SVG
   (land, parks, water, roads, and a few labels: places, lakes and rivers, big road numbers), and stores it. The page shows an
   ordinary `<img>`: no map library and no script in the browser, so the report can hold several maps cheaply. Until a picture
   exists the screen shows the plain canvas, never a broken image.
3. **Behind a port, like the data provider:** `BasemapProvider` (`ports/basemap-provider.ts`), one backend (`providers/protomaps/`),
   chosen by `factory.ts` from `LOCAL_INTEL_BASEMAP_PMTILES_URL`. Fail closed: unset means plain. Swapping the map data source or
   the whole backend is a setting.
4. **One view for pins and pictures:** `HEAT_MAP_VIEW` (512 px, zoom at most 15, the most detailed level the data has) in the core.
   A test proves the picture's view equals the pins' view for every grid size and radius in both markets. The storage key holds
   the look version, so a restyle draws fresh pictures.
5. **No built-in map address, in testing or production.** The data file's address is a setting with no default. For a trial the
   public Source Cooperative copy works; for production we host our own copy (the data provider asks that its builds are copied,
   not hotlinked, and daily build addresses expire within a week).
6. **Credit "© OpenStreetMap" on every map that uses it**, including the small before and after maps and the report.
7. **Only the open map layers.** The satellite land-cover layer is not read, because it comes from another source that needs its
   own credit. Text uses the visitor's own fonts, so no font files (and no font licence question).
8. **Wall exception, narrow:** `pmtiles`, `@mapbox/vector-tile` and `pbf` (all BSD-3) may be imported only inside
   `providers/protomaps/`. A boundary test enforces it and also fences the new vendor names.

## Licence findings (read 2026-12-01; not legal advice)

- **Verified from the data provider's own pages:** the tiles are an OpenStreetMap "Produced Work" under the ODbL with no field-of-use
  limit stated; "must visibly attribute © OpenStreetMap - for example, in the corner of the map display"; the code is BSD-3; the
  map design is CC0; PMTiles is an open specification; the three libraries are BSD-3 (checked on npm).
- **Not confirmed:** one summary said that publishing a produced work means publishing the underlying database. That reading
  conflicts with how the ODbL treats produced works (a notice is needed, the database duty is about derivative databases) and was not
  confirmed from the licence text. Our pins are a separate layer drawn over the picture, not data added to it. **Get this confirmed
  by someone qualified before launch.**
- **Not checked:** the provider's font and icon assets (we use none), and the Overture attribution page.

## Options considered

- **A. Paid tile provider (about $20 a month).** Real map, one setting, already built. Rejected as the first choice only because the
  owner preferred no monthly fee; it remains the fallback and wins automatically when its address is set.
- **B. Our own picture from open data (chosen).** No per-view fee. More to own: the map file, the painter, the look.
- **C. Google's map.** Exact Google look; billing per load and its own terms. Not chosen.
- **D. The plain canvas for good.** Free and safe, but no streets. Kept as the fallback.
- **Client-side vector map (MapLibre in the browser).** Rejected: a heavy script and one WebGL context per map, and a report can hold six
  or more maps.

## Consequences

- **Production needs our own copy of the map data** at an https address that allows range requests (our server or object storage).
  The whole planet file is about 140 GB; a country or a set of city areas is far smaller, cut with the `pmtiles extract` command and
  `--bbox` and `--maxzoom=15`. **The size of an India and a US cut has not been measured**; measure before choosing storage. Draw once
  per area keeps reads from it tiny, but at large scale the egress comes from our own storage, not a public host.
- A new area shows the plain canvas on its first visit and the picture from the next one (it is drawn after the page is sent).
- Pictures stay in light colours in dark mode, like any map. Each is about 70 KB in a quiet area and up to about 300 KB (90 KB
  compressed) in the densest city, kept under a size budget by dropping the smallest roads first.
- Data is a snapshot: refreshing the file (once or twice a year) and bumping `PAINT_STYLE_VERSION` redraws pictures.
- Not drawn: buildings, shops and other points of interest, paths at low zoom. Deliberate, for size and clarity under a pin.
- Reusable for the PDF and the share link later: an SVG converts to an image on the server, which tile-based maps could not give us.
