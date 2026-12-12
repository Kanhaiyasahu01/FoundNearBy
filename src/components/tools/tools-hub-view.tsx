import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { FEATURE_ICONS, UTILITY_ICONS } from "@/components/app/tool-icons";
import {
  groupedToolFeatures,
  type ToolBadgeKey,
  type ToolFeature,
} from "@/components/app/tools-catalog";
import { groupedUtilityTools } from "@/components/app/utility-tools-catalog";
import { cn } from "@/lib/utils";
import { getWorkspace } from "@/server/business/access";
import { loadToolBadges } from "@/server/tools/badges";
import { readToolsCapabilities } from "@/server/tools/capabilities";

type Badges = Readonly<Record<ToolBadgeKey, number>>;

function countLabel(count: number | undefined): string | null {
  if (!count || count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

/** A growth tool as a card: big tap target, a line of detail, and the count waiting for the owner. */
function GrowCard({ item, badges }: { item: ToolFeature; badges: Badges }) {
  const Icon = FEATURE_ICONS[item.icon];
  const count = countLabel(item.badge ? badges[item.badge] : undefined);
  return (
    <li className="min-w-0">
      <Link
        href={item.href}
        className="group flex min-h-16 min-w-0 items-center gap-3 rounded-2xl border border-line bg-card px-3 py-2.5 transition active:scale-[0.99] active:bg-lime/30 lg:hover:bg-paper-deep"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-lime">
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-ink">{item.title}</span>
            {item.premium ? (
              <span className="shrink-0 rounded-full bg-lime px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-ink">
                Premium
              </span>
            ) : null}
          </span>
          <span className="block truncate text-xs text-brand-muted">{item.detail}</span>
        </span>
        {count ? (
          <span
            className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-bold text-lime"
            aria-label={`${count} waiting for you`}
          >
            {count}
          </span>
        ) : null}
        <ChevronRightIcon className="size-4 shrink-0 text-brand-muted" aria-hidden />
      </Link>
    </li>
  );
}

/** A tool as a compact icon tile (the same look the old Home launcher had). */
function IconTile({ item, badges }: { item: ToolFeature; badges: Badges }) {
  const Icon = FEATURE_ICONS[item.icon];
  const count = countLabel(item.badge ? badges[item.badge] : undefined);
  return (
    <li>
      <Link
        href={item.href}
        className="group flex min-h-[4.75rem] flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-center transition active:bg-lime/30 lg:hover:bg-paper-deep"
      >
        <span className="relative flex size-11 items-center justify-center rounded-full bg-brand text-lime transition group-active:scale-95">
          <Icon className="size-5" aria-hidden />
          {count ? (
            <span
              className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-lime px-1 text-[9px] font-bold text-accent-ink ring-2 ring-card"
              aria-label={`${count} waiting for you`}
            >
              {count}
            </span>
          ) : null}
        </span>
        <span className="line-clamp-2 text-[11px] leading-tight font-semibold text-ink">{item.title}</span>
      </Link>
    </li>
  );
}

/**
 * Tools hub (`/tools`, the middle tab): everything the owner runs on demand (ADR 0034).
 * 1. Grow your business first, as cards with the counts waiting for the owner (Reviews, posts,
 *    photos, ask for reviews, enquiries).
 * 2. Agent work, Analytics and the workspace as compact tiles.
 * 3. Checks and ideas (the visibility audit, honest Soon items) at the bottom.
 * Capability-gated tools never appear as dead tiles. Server-rendered; the only data is two counts.
 */
export async function ToolsHubView() {
  const workspace = await getWorkspace();
  const businessId = workspace?.business?.id;
  const badges: Badges = businessId ? await loadToolBadges(businessId) : { reviews: 0, actions: 0 };

  const [grow, ...others] = groupedToolFeatures(readToolsCapabilities());
  const utilities = groupedUtilityTools();

  return (
    <div className="w-full space-y-4">
      <header>
        <p className="text-xs font-semibold text-brand-muted md:text-sm">Run anytime</p>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink md:text-4xl">Tools</h1>
        <p className="mt-1 max-w-xl text-sm text-brand-muted">
          Everything you can do for your Google profile, with the tools that grow it first. What needs you today is on Home.
        </p>
      </header>

      {grow ? (
        <section aria-labelledby="tools-grow" className="rounded-3xl border border-line bg-card p-3 sm:p-4">
          <h2 id="tools-grow" className="px-1 font-display text-base font-semibold text-ink">
            {grow.label}
          </h2>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {grow.items.map((item) => (
              <GrowCard key={item.id} item={item} badges={badges} />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
        {others.map((group) => (
          <section
            key={group.group}
            aria-labelledby={`tools-${group.group}`}
            className="rounded-3xl border border-line bg-card p-3 sm:p-4"
          >
            <h2 id={`tools-${group.group}`} className="px-1 font-display text-base font-semibold text-ink">
              {group.label}
            </h2>
            <ul className="mt-1 grid grid-cols-4 gap-x-1 gap-y-1">
              {group.items.map((item) => (
                <IconTile key={item.id} item={item} badges={badges} />
              ))}
            </ul>
          </section>
        ))}

        {utilities.map((group) => (
          <section
            key={group.group}
            aria-labelledby={`utility-${group.group}`}
            className="rounded-3xl border border-line bg-card p-3 sm:p-4"
          >
            <h2 id={`utility-${group.group}`} className="px-1 font-display text-base font-semibold text-ink">
              {group.label}
            </h2>
            <ul className="mt-1 grid grid-cols-4 gap-x-1 gap-y-1">
              {group.items.map((item) => {
                const Icon = UTILITY_ICONS[item.icon];
                const tile = (
                  <>
                    <span
                      className={cn(
                        "flex size-11 items-center justify-center rounded-full transition",
                        item.status === "live" ? "bg-brand text-lime group-active:scale-95" : "bg-paper-deep text-brand-muted"
                      )}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span
                      className={cn(
                        "line-clamp-2 text-[11px] leading-tight font-semibold",
                        item.status === "live" ? "text-ink" : "text-brand-muted"
                      )}
                    >
                      {item.title}
                    </span>
                    {item.status === "soon" ? (
                      <span className="rounded-full bg-paper-deep px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-brand-muted uppercase">
                        Soon
                      </span>
                    ) : null}
                  </>
                );

                return (
                  <li key={item.id}>
                    {item.status === "live" && item.href ? (
                      <Link
                        href={item.href}
                        className="group flex min-h-[4.75rem] flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-center transition active:bg-lime/30 lg:hover:bg-paper-deep"
                      >
                        {tile}
                      </Link>
                    ) : (
                      <span
                        className="flex min-h-[4.75rem] flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-center"
                        aria-disabled="true"
                      >
                        {tile}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
