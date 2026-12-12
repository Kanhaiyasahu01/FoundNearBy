import type { ActionView } from "@/server/actions/store";
import { displayFieldValue, GBP_FIELD_LABEL } from "@/server/actions/payload";

/**
 * How much attention an item needs (never how much authority: every one still waits for the
 * owner). `routine` is a scheduled post, a 4 to 5 star reply or a photo; `careful` is anything that
 * changes the listing and any reply to an unhappy or unrated customer.
 */
export type ReadyTier = "routine" | "careful";

/** One waiting item as the Ready list shows it. */
export type ReadyRow = {
  id: string;
  kind: ActionView["kind"];
  title: string;
  /** The first lines of the real text, so the owner sees what they are about to approve. */
  preview: string;
  tier: ReadyTier;
  /** "Tue 10:00" for a scheduled post, else null. */
  goesLive: string | null;
  /** When it is due (a post's slot, else when it was prepared): the queue's order. */
  dueAt: number;
};

const PREVIEW_MAX = 140;

/** The tier of one waiting action. Pure. */
export function tierOf(view: Pick<ActionView, "kind" | "starRating">): ReadyTier {
  // It publishes a public page and spends AI credits: always looked at with care.
  if (view.kind === "profile" || view.kind === "website_generate") return "careful";
  if (view.kind === "review_reply") {
    return view.starRating !== null && view.starRating >= 4 ? "routine" : "careful";
  }
  return "routine";
}

/** A short one-line preview: collapsed whitespace, cut with an ellipsis. */
export function previewOf(text: string, max: number = PREVIEW_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

/**
 * "Tue 24 Nov, 10:00" in the business's time zone, or null when the time is missing or invalid. The DATE is part
 * of it: a weekly series has one post per week, and "Fri 10:00" twice looked like two posts at the same time.
 */
export function formatGoesLive(iso: string | null, timeZone: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  // Separate parts joined by hand: one formatter would add its own commas and its own order.
  const weekday = new Intl.DateTimeFormat("en-IN", { timeZone, weekday: "short" }).format(date);
  const dayOfMonth = new Intl.DateTimeFormat("en-IN", { timeZone, day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat("en-IN", { timeZone, month: "short" }).format(date);
  const time = new Intl.DateTimeFormat("en-IN", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  return `${weekday} ${dayOfMonth} ${month}, ${time}`;
}

function titleOf(view: ActionView, goesLive: string | null): string {
  if (view.kind === "local_post") {
    // "Planned for", not "goes live": it only goes live if the owner approves it.
    const base = goesLive ? `Post · planned for ${goesLive}` : "Post";
    // The agent wanted a photo for this post and none was added yet.
    return view.needsPhoto ? `${base} · needs a photo` : base;
  }
  if (view.kind === "review_reply") {
    const who = view.reviewerDisplayName ?? "a customer";
    return view.starRating ? `Reply to ${who} (${view.starRating}★)` : `Reply to ${who}`;
  }
  if (view.kind === "media_create") return goesLive ? `Photo · planned for ${goesLive}` : "Photo";
  if (view.kind === "place_action_link") return `Add a link: ${view.current ?? "booking or ordering"}`;
  if (view.kind === "website_generate") return "Build your website";
  if (view.field === "description") return "New description";
  return view.field ? GBP_FIELD_LABEL[view.field] : view.title;
}

function previewFor(view: ActionView): string {
  if (view.kind === "website_generate") {
    return view.value ? previewOf(`Your note: ${view.value}`) : "A simple website built from your business details. Nothing goes live until you approve.";
  }
  if (view.kind === "profile" && view.field) return previewOf(displayFieldValue(view.field, view.value));
  return previewOf(view.value);
}

/**
 * Turn waiting actions into the rows of the Ready list, in queue order: the soonest due first
 * (a post's slot, otherwise when it was prepared), ties by id so the order never flickers. The
 * list on Home and the queue after each approval both use this, so "next" is always the next row.
 */
export function buildReadyRows(views: readonly ActionView[], timeZone: string): ReadyRow[] {
  return views
    .map((view): ReadyRow => {
      const goesLive = view.kind === "local_post" || view.kind === "media_create" ? formatGoesLive(view.scheduledFor, timeZone) : null;
      const scheduled = view.scheduledFor ? new Date(view.scheduledFor).getTime() : Number.NaN;
      return {
        id: view.id,
        kind: view.kind,
        title: titleOf(view, goesLive),
        preview: previewFor(view),
        tier: tierOf(view),
        goesLive,
        dueAt: Number.isNaN(scheduled) ? view.createdAt.getTime() : scheduled,
      };
    })
    .sort((a, b) => a.dueAt - b.dueAt || a.id.localeCompare(b.id));
}

/** Most skipped ids one queue keeps (far above a real queue; bounds the form field and the URL). */
const MAX_SKIPPED = 40;
const QUEUE_ID = /^[A-Za-z0-9_-]{8,40}$/;

/** The ids the owner skipped for now, from a `skip=a,b` value: only well-formed ids, bounded. */
export function parseSkipped(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .filter((id) => QUEUE_ID.test(id))
    .slice(0, MAX_SKIPPED);
}

/**
 * The item to show after the owner decides on `currentId`: the first row that is not the current
 * one and not one they chose to skip for now; null when nothing else waits. Pure.
 */
export function nextReadyId(rows: readonly ReadyRow[], currentId: string, skipped: readonly string[]): string | null {
  const next = rows.find((row) => row.id !== currentId && !skipped.includes(row.id));
  return next?.id ?? null;
}
