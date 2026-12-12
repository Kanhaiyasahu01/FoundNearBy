import type { ActionStatus } from "@/generated/prisma/enums";
import type { PostTopic } from "@/server/posts/topic";
import {
  approvedLocalPostSchema,
  localPostPayloadSchema,
} from "@/server/posts/payload";

/** Narrow row the calendar needs; never the whole Action model. */
export type CalendarPostRow = {
  id: string;
  status: ActionStatus;
  payload: unknown;
  approvedPayload: unknown;
  lastError: string | null;
  createdAt: Date;
};

/** One post on the content calendar. */
export type CalendarPost = {
  id: string;
  status: ActionStatus;
  summary: string;
  /** Photo on the post (public https URL), or null. */
  imageUrl: string | null;
  /** Update, event or offer. */
  topic: PostTopic;
  /** ISO instant the post is meant to go out, or null = right after approval. */
  scheduledFor: string | null;
  seriesId: string | null;
  seriesIndex: number | null;
  seriesTotal: number | null;
  lastError: string | null;
};

export type CalendarSeries = {
  seriesId: string;
  total: number;
  /** Posts in this series still waiting for the owner's approval. */
  waiting: number;
};

export type PostCalendar = {
  /** Not yet sent (waiting, queued or scheduled), soonest first. */
  upcoming: readonly CalendarPost[];
  /** Already sent / failed, newest first. */
  history: readonly CalendarPost[];
  /** Series with at least one post waiting for approval. */
  seriesToApprove: readonly CalendarSeries[];
};

/** Statuses where the post has not reached Google yet. */
const PENDING: ReadonlySet<ActionStatus> = new Set([
  "AWAITING_APPROVAL",
  "APPROVED",
  "RUNNING",
]);

/** Read the frozen payload when approved, else the proposal; null if unreadable. */
function toCalendarPost(row: CalendarPostRow): CalendarPost | null {
  const source = row.approvedPayload ?? row.payload;
  const parsed =
    row.approvedPayload != null
      ? approvedLocalPostSchema.safeParse(source)
      : localPostPayloadSchema.safeParse(source);
  if (!parsed.success) return null;
  const data = parsed.data;
  return {
    id: row.id,
    status: row.status,
    summary: data.summary,
    imageUrl: data.imageUrl ?? null,
    topic: data.topicType,
    scheduledFor: data.scheduledFor ?? null,
    seriesId: data.seriesId ?? null,
    seriesIndex: data.seriesIndex ?? null,
    seriesTotal: data.seriesTotal ?? null,
    lastError: row.lastError,
  };
}

function sortKey(post: CalendarPost, createdAt: Map<string, number>): number {
  return post.scheduledFor
    ? new Date(post.scheduledFor).getTime()
    : (createdAt.get(post.id) ?? 0);
}

/**
 * Split post actions into an upcoming schedule and a history, and find the
 * series that still need approval. Pure so ordering and grouping are tested.
 * Dismissed posts are hidden; unreadable rows are skipped, never guessed.
 */
export function buildPostCalendar(
  rows: readonly CalendarPostRow[]
): PostCalendar {
  const createdAt = new Map(rows.map((r) => [r.id, r.createdAt.getTime()]));
  const posts = rows
    .filter((r) => r.status !== "DISMISSED")
    .map(toCalendarPost)
    .filter((p): p is CalendarPost => p !== null);

  const upcoming = posts
    .filter((p) => PENDING.has(p.status))
    .sort((a, b) => sortKey(a, createdAt) - sortKey(b, createdAt));
  const history = posts
    .filter((p) => !PENDING.has(p.status))
    .sort((a, b) => sortKey(b, createdAt) - sortKey(a, createdAt));

  const bySeries = new Map<string, CalendarSeries>();
  for (const post of upcoming) {
    if (!post.seriesId || post.status !== "AWAITING_APPROVAL") continue;
    const existing = bySeries.get(post.seriesId);
    bySeries.set(post.seriesId, {
      seriesId: post.seriesId,
      total: post.seriesTotal ?? 1,
      waiting: (existing?.waiting ?? 0) + 1,
    });
  }

  return { upcoming, history, seriesToApprove: [...bySeries.values()] };
}
