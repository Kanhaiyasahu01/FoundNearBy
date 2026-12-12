import type { MapView } from "../core/map-view";

/** A finished base map picture: an SVG, and the credit that must be shown wherever it is shown. */
export type RenderedBasemap = {
  readonly svg: string;
  /** Text to show on the map, for example "© OpenStreetMap". */
  readonly attribution: string;
  /** Where the credit links to. */
  readonly attributionUrl: string;
};

/** The part of a map view a base map is drawn for: its zoom, its square side in pixels, and the tiles that cover it. */
export type BasemapView = Pick<MapView, "zoom" | "size" | "tiles">;

/**
 * Draws the picture that sits behind the heat map's pins, for one view. The view is the same one the pins are placed on, so the
 * two always line up. A backend reads map data from wherever it is configured to; callers never know where. When the data cannot be
 * reached it throws `LocalIntelRetryableError` and nothing is stored, so the screen keeps its plain background and tries again later.
 */
export interface BasemapProvider {
  /** Changes when the look of the pictures changes, so stored pictures are drawn again. */
  readonly styleVersion: number;
  /** Draws one view. */
  render(view: BasemapView, signal?: AbortSignal): Promise<RenderedBasemap>;
}
