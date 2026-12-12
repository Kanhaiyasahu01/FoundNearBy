import { readFileSync } from "node:fs";
import path from "node:path";

/** One real vector map tile (zoom 13, column 5963, row 3575) near Sunrise Medical Store, already decompressed. See tiles/README.md. */
export const SAMPLE_TILE = { z: 13, x: 5963, y: 3575 } as const;

/** The bytes of that tile. A fresh copy each call, so a test can never change what another test reads. */
export function sunriseTileBytes(): Uint8Array {
  return new Uint8Array(readFileSync(path.resolve(__dirname, "tiles/sunrise-13-5963-3575.mvt")));
}
