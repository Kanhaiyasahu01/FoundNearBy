import { ChevronRightIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Sizing shared by every insight card and its skeleton: a fixed-width snap
 * card inside the phone rail, a fluid grid cell from `md`. One constant so a
 * Suspense skeleton can never drift from the loaded card (no layout shift).
 */
export const INSIGHT_CARD_SIZE = "min-h-44 w-[17rem] shrink-0 snap-start md:w-auto";

type InsightRailProps = {
  title: string;
  children: ReactNode;
  /** Keep the heading for screen readers only (the section around it already shows one). */
  hideTitle?: boolean;
};

/**
 * Secondary content rail: horizontal snap-scroll on phones (so details stay one
 * swipe away instead of lengthening the page), a 2/3-column grid on wider
 * screens where nothing needs to scroll.
 */
export function InsightRail({ title, children, hideTitle = false }: InsightRailProps) {
  return (
    <section aria-label={title} className="min-w-0 max-w-full">
      <h2 className={hideTitle ? "sr-only" : "px-1 font-display text-lg font-semibold text-ink"}>
        {title}
      </h2>
      {/*
        Negative margin bleeds the scroller to the page gutters on phones.
        min-w-0 + overscroll-x-contain keep the wide card row inside this
        scrollport so the document itself never grows sideways.
      */}
      <div className="-mx-4 mt-2 flex min-w-0 snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 md:mx-0 md:scroll-px-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 xl:grid-cols-3 [&::-webkit-scrollbar]:hidden">
        {children}
      </div>
    </section>
  );
}

type InsightCardProps = {
  icon: LucideIcon;
  title: string;
  /** Small line under the title (range, status…). */
  caption?: string;
  /** Where the whole card goes; omit for a non-interactive card. */
  href?: string;
  children: ReactNode;
};

/**
 * One tile in the insight rail. Whole card is the tap target when `href` is
 * set; content stays short on purpose (the full view lives behind the link).
 */
export function InsightCard({
  icon: Icon,
  title,
  caption,
  href,
  children,
}: InsightCardProps) {
  const body = (
    <>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lime/50 text-accent-ink">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-ink">{title}</h3>
          {caption ? (
            <p className="mt-0.5 truncate text-xs text-brand-muted">{caption}</p>
          ) : null}
        </div>
        {href ? (
          <ChevronRightIcon className="mt-1 size-4 shrink-0 text-brand-muted" />
        ) : null}
      </div>
      <div className="mt-3 flex-1">{children}</div>
    </>
  );

  const shell = cn(
    INSIGHT_CARD_SIZE,
    "flex flex-col rounded-3xl border border-line bg-card p-4"
  );

  return href ? (
    <Link
      href={href}
      className={cn(shell, "transition active:bg-lime/20 lg:hover:border-ink")}
    >
      {body}
    </Link>
  ) : (
    <div className={shell}>{body}</div>
  );
}

/** Loading placeholder with the exact insight-card footprint. */
export function InsightCardSkeleton() {
  return (
    <div
      aria-hidden
      className={cn(INSIGHT_CARD_SIZE, "animate-pulse rounded-3xl bg-paper-deep")}
    />
  );
}
