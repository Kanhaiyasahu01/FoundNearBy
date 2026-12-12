import { BAND_CLASS } from "@/components/local-intel/rank-legend";
import { cn } from "@/lib/utils";
import type { GridCell } from "@/server/local-intel-app/view-model";

/**
 * A small picture of the heat map for Home. No numbers and no links (the full map is one tap away), and hidden from screen
 * readers because the card around it already says the same thing in words.
 */
export function MiniRankGrid({ cells, className }: { cells: GridCell[][]; className?: string }) {
  const size = cells.length;
  return (
    <div
      aria-hidden
      className={cn("grid gap-0.5", className)}
      style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}
    >
      {cells.flat().map((cell) => (
        <span key={`${cell.row}-${cell.col}`} className={cn("aspect-square rounded-[3px]", BAND_CLASS[cell.band].replace("animate-pulse", ""))} />
      ))}
    </div>
  );
}
