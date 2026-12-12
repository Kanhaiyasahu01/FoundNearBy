import type { RankBand } from "@/server/local-intel";
import { cn } from "@/lib/utils";

/** Colour for each rank band (shared by the map, the small map on Home and the report). Always paired with the printed rank, so colour is never the only signal. */
export const BAND_CLASS: Record<RankBand, string> = {
  top: "bg-emerald-600 text-white",
  good: "bg-amber-400 text-ink",
  deep: "bg-red-600 text-white",
  not_found: "bg-neutral-900 text-white",
  pending: "animate-pulse bg-paper-deep text-brand-muted",
  failed: "border border-dashed border-line bg-card text-brand-muted",
  unavailable: "border border-dashed border-line bg-card text-brand-muted",
};

/** The legend entries, in the order shown. Green is a top-3 position, black means not in the top 20 (as a leading competitor shows it). */
const LEGEND: { band: RankBand; label: string }[] = [
  { band: "top", label: "1–3" },
  { band: "good", label: "4–10" },
  { band: "deep", label: "11–20" },
  { band: "not_found", label: "20+ (not found)" },
  { band: "failed", label: "No result" },
];

/** The colour key shared by every heat map. */
export function RankLegend() {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-brand-muted" aria-label="Colour key">
      {LEGEND.map((entry) => (
        <li key={entry.band} className="flex items-center gap-1.5">
          <span className={cn("inline-block size-3 rounded-full", BAND_CLASS[entry.band].replace("animate-pulse", ""))} />
          {entry.label}
        </li>
      ))}
    </ul>
  );
}
