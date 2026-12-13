import { ArrowRightIcon, MapPinIcon, PhoneIcon, ShieldAlertIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import Link from "next/link";
import { ScoreRing } from "@/components/dashboard/score-ring";
import type { VerifyCue } from "@/server/channels/gbp/verify-cue";
import { describeChange, type HomeScoreModel, type ScoreTile } from "@/server/optimization/home-model";

type HomeHeroProps = {
  businessName: string;
  category: string;
  place: string;
  contact: string | null;
  /** The Local Visibility Score and what it needs, read from the stored scan. */
  score: HomeScoreModel;
  /** The small scores under it (Home passes automation and reviews). */
  tiles: readonly ScoreTile[];
  /** The red "Not verified, verify now" cue; null when Google shows the listing verified or unknown. */
  verifyCue?: VerifyCue | null;
};

/** The one line under "Local Visibility Score", by state. */
function scoreCaption(score: HomeScoreModel): string {
  switch (score.state) {
    case "pending":
      return "Checking your Google profile…";
    case "unverified":
      return "Verify your Google profile to see your score";
    case "limited":
      return "Not enough data yet to score your Google profile";
    case "scored":
      return score.tasks.length > 0
        ? `${score.tasks.length} ${score.tasks.length === 1 ? "fix" : "fixes"} to reach 100 (${score.potentialGain} points to go)`
        : "Everything we check is in good shape";
  }
}

/**
 * Compact dark banner at the top of Home: business identity and the Local Visibility Score
 * (how complete and active the listing is, with this week's change), so the first screen
 * answers "how is my listing doing" and the card below says what to do today.
 */
export function HomeHero({ businessName, category, place, contact, score, tiles, verifyCue }: HomeHeroProps) {
  const change = describeChange(score.change);
  const ChangeIcon = score.change && score.change.delta < 0 ? TrendingDownIcon : TrendingUpIcon;

  return (
    <section className={`min-w-0 max-w-full overflow-hidden rounded-3xl bg-brand p-4 text-white sm:p-5 xl:p-6 fnb-desktop-hero`}>
      <div className="flex items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h2 className="line-clamp-2 font-display text-xl leading-tight font-semibold">{businessName}</h2>
          <p className="mt-0.5 truncate text-sm text-white/70">{category}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Link
              href="/tools/business"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-lime px-3.5 text-xs font-semibold text-accent-ink transition active:scale-[0.97]"
            >
              Edit profile
              <ArrowRightIcon className="size-3.5" />
            </Link>
            {verifyCue ? (
              // Always shown until Google reports the listing as verified.
              <a
                href={verifyCue.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition active:scale-[0.97] ${verifyCue.tone === "red" ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950"}`}
              >
                <ShieldAlertIcon className="size-3.5" aria-hidden />
                {verifyCue.label}
              </a>
            ) : null}
          </div>
        </div>
        <ScoreRing value={score.score} />
      </div>

      {/* Place and phone as one quiet line (two pill rows made the banner tall). */}
      {place || contact ? (
        <p className="mt-2.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-medium text-white/80">
          {place ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPinIcon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{place}</span>
            </span>
          ) : null}
          {contact ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <PhoneIcon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{contact}</span>
            </span>
          ) : null}
        </p>
      ) : null}

      {/* Opens the full score: every fix, what already passes, what is not checked yet. */}
      <Link
        href="/tools/score"
        className="mt-3 flex min-h-11 items-center justify-between gap-3 border-t border-white/10 pt-3 transition active:opacity-80"
      >
        <span className="min-w-0">
          <span className="block text-[11px] font-semibold tracking-wide text-white/65 uppercase">Local Visibility Score</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-white/85">
            {change ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold text-white">
                <ChangeIcon className="size-3.5" aria-hidden />
                {change}
              </span>
            ) : null}
            <span>{scoreCaption(score)}</span>
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-lime">
          See all
          <ArrowRightIcon className="size-3.5" aria-hidden />
        </span>
      </Link>

      {/* Two small numbers the owner can move (automation and reviews), side by side in one short row. The week's
          sends and the customer numbers live lower on Home. */}
      <ul className="mt-3 grid min-w-0 grid-cols-2 gap-2">
        {tiles.map((tile) => (
          <li key={tile.key} className="min-w-0">
            <Link
              href={tile.href}
              className="flex min-h-[3.75rem] min-w-0 flex-col justify-center rounded-2xl bg-white/10 px-3 py-2 transition active:bg-white/20 lg:hover:bg-white/15"
            >
              <span className="truncate text-[10px] font-semibold tracking-wide text-white/65 uppercase">{tile.label}</span>
              <span className="mt-0.5 truncate font-display text-xl font-semibold text-white">{tile.value}</span>
              <span className="truncate text-[11px] text-white/60">{tile.hint}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
