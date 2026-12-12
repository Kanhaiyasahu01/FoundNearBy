import { BAND_CLASS } from "@/components/local-intel/rank-legend";
import { cn } from "@/lib/utils";
import type { RankBand } from "@/server/local-intel";

/**
 * One headline number of a heat map (average position, top-3 share, found share). With a `band` the tile takes the colour of
 * that band, exactly as a pin does (green for the top 3), so the number and the map agree at a glance. The number is always
 * printed, so colour is never the only signal. `note` is a short line under it, such as how far it moved.
 */
export function RankStat({ label, value, band = null, note = null }: { label: string; value: string; band?: RankBand | null; note?: string | null }) {
  return (
    <div className={cn("rounded-2xl px-3 py-2.5", band ? BAND_CLASS[band] : "bg-paper-deep")}>
      <p className={cn("text-xs", band ? "opacity-90" : "text-brand-muted")}>{label}</p>
      <p className={cn("mt-0.5 text-lg font-semibold tabular-nums", !band && "text-ink")}>{value}</p>
      {note ? <p className={cn("mt-0.5 text-[11px] leading-tight font-semibold", !band && "text-brand-muted")}>{note}</p> : null}
    </div>
  );
}

/** A share as a whole percentage, or a dash when nothing was scored. */
export const percent = (share: number | null) => (share === null ? "–" : `${Math.round(share * 100)}%`);
