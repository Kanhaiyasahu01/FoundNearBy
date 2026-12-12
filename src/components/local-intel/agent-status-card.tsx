import { BotIcon } from "lucide-react";
import Link from "next/link";

type AgentStatusCardProps = {
  /** True when there is no connected Google listing to set up from. */
  needsGoogle: boolean;
  /** True when the AI agent starts the monthly scans by itself. */
  agentScans: boolean;
};

/**
 * What the owner sees in production before there are results: no form and no button, only what the AI agent is doing, or the
 * one thing the owner has to do (connect Google). The agent reads the Google profile, sets Maps ranking up and scans every
 * month by itself.
 */
export function AgentStatusCard({ needsGoogle, agentScans }: AgentStatusCardProps) {
  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <BotIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Your AI agent handles this</h2>
          {needsGoogle ? (
            <>
              <p className="mt-1 text-sm text-brand-muted">
                Connect your Google profile and your AI agent will track where you rank on Google Maps, every month, with nothing for you to set up.
              </p>
              <Link href="/tools/connect" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-lime">
                Connect Google
              </Link>
            </>
          ) : agentScans ? (
            <p className="mt-1 text-sm text-brand-muted">
              It reads your Google profile, picks the keywords customers use, scans the map and shows your results here. It checks in every day and scans again every month.
            </p>
          ) : (
            <p className="mt-1 text-sm text-brand-muted">Map ranking is not switched on for your account yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}
