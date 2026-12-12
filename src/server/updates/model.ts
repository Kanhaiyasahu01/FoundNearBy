/**
 * The weekly update and the monthly report an owner gets outside the app: what FoundNearBy did on their
 * Google profile, how customers found them, their reviews, and what waits for them. This module only
 * turns numbers into words; the data is gathered in `load.ts` and drawn in `render.ts`. Pure, so every
 * honesty rule (no invented numbers, Google data missing is said so, an unverified listing gets a short
 * "verify" note, not silence) is unit-tested.
 */

/** Which update this is. */
export type UpdateKind = "weekly" | "monthly";

/** Work FoundNearBy sent to Google in the period (sent counts; it is read back separately). */
export type UpdateDone = { replies: number; posts: number; photos: number; profile: number };

/** One Google performance figure for the period and the period before it. */
export type UpdateMetric = { value: number; previous: number | null };

/** Customers' actions from the profile, for the period. Null when Google has not shared them. */
export type UpdatePerformance = {
  calls: UpdateMetric;
  directions: UpdateMetric;
  websiteClicks: UpdateMetric;
} | null;

/** Reviews in the period, from the synced history. Null when none have ever been synced. */
export type UpdateReviews = {
  newCount: number;
  /** Average star rating of the period's new reviews; null with none. */
  average: number | null;
  previousAverage: number | null;
  /** All reviews that still have no reply. */
  unreplied: number;
  /** Of those, how many are 1 to 3 stars (they always wait for the owner). */
  lowUnreplied: number;
} | null;

/** The Local Visibility Score now, and its change over the last week when known. */
export type UpdateScore = { value: number; change: number | null } | null;

/** Everything one update is built from. */
export type UpdateInput = {
  kind: UpdateKind;
  businessName: string;
  /** "3 to 9 Nov 2026" or "October 2026". */
  periodLabel: string;
  /** False when Google reports the listing unverified: FoundNearBy's Google work is paused. */
  listingVerified: boolean;
  done: UpdateDone;
  /** Drafts waiting for the owner's OK right now. */
  waitingForOwner: number;
  performance: UpdatePerformance;
  reviews: UpdateReviews;
  score: UpdateScore;
  /** Search phrases for the month (monthly only), already formatted ("fewer than 15 people"). */
  phrases: readonly { keyword: string; label: string }[] | null;
  /** Where the buttons lead. */
  urls: { open: string; reports: string; verify: string };
};

/** One line of numbers: a label, a value, and how it changed. */
export type UpdateRow = {
  label: string;
  value: string;
  change: { text: string; tone: "up" | "down" | "flat" } | null;
};

/** One block of the email. */
export type UpdateSection =
  | { id: string; title: string; type: "rows"; rows: readonly UpdateRow[]; note: string | null }
  | { id: string; title: string; type: "list"; items: readonly string[]; note: string | null }
  | { id: string; title: string; type: "text"; text: string };

/** The finished update, ready to draw. */
export type UpdateView = {
  kind: UpdateKind;
  subject: string;
  /** The grey line mail apps show beside the subject. */
  preheader: string;
  headline: string;
  intro: string;
  sections: readonly UpdateSection[];
  /** The one button. */
  cta: { label: string; url: string };
};

/** "1 review", "3 reviews". */
export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** How a number changed against the period before: "up 3", "down 2", "same as before"; null with no baseline. */
export function describeChange(value: number, previous: number | null, periodWord: string): UpdateRow["change"] {
  if (previous === null) return null;
  const delta = value - previous;
  if (delta === 0) return { text: `same as the ${periodWord} before`, tone: "flat" };
  return delta > 0
    ? { text: `up ${delta} on the ${periodWord} before`, tone: "up" }
    : { text: `down ${-delta} on the ${periodWord} before`, tone: "down" };
}

function stars(value: number): string {
  return `${value.toFixed(1)} stars`;
}

function doneItems(done: UpdateDone): string[] {
  const items: string[] = [];
  if (done.replies > 0) items.push(`Replied to ${plural(done.replies, "review")}`);
  if (done.posts > 0) items.push(`Published ${plural(done.posts, "post")}`);
  if (done.photos > 0) items.push(`Added ${plural(done.photos, "photo")}`);
  if (done.profile > 0) items.push(`Made ${plural(done.profile, "update")} to your profile`);
  return items;
}

function subjectFor(input: UpdateInput, doneCount: number): string {
  const when = input.kind === "weekly" ? "this week" : input.periodLabel;
  if (!input.listingVerified) return `${input.businessName}: verify your Google profile`;
  if (input.kind === "monthly") return `${input.businessName}: your Google profile report for ${input.periodLabel}`;
  return doneCount > 0
    ? `${input.businessName}: ${plural(doneCount, "thing")} done on your Google profile ${when}`
    : `${input.businessName}: your Google profile ${when}`;
}

/**
 * Build the update. An unverified listing gets a short note on how to verify (the email is not a Google
 * feature, so it still goes out). Otherwise: what was done, how customers found the business, reviews,
 * the score, search phrases (monthly), and what waits for the owner. Anything Google has not shared is
 * said so, never filled in.
 */
export function buildUpdate(input: UpdateInput): UpdateView {
  const period = input.kind === "weekly" ? "week" : "month";
  const doneCount = input.done.replies + input.done.posts + input.done.photos + input.done.profile;

  if (!input.listingVerified) {
    return {
      kind: input.kind,
      subject: subjectFor(input, 0),
      preheader: "FoundNearBy cannot work on your Google profile until Google verifies it.",
      headline: "Your Google profile is not verified yet",
      intro: `Here is your ${period === "week" ? "weekly update" : "monthly report"} for ${input.periodLabel}.`,
      sections: [
        {
          id: "verify",
          title: "What to do",
          type: "text",
          text: "Google has not verified this profile, so it only lets the verified owner change it. Until it is verified, FoundNearBy pauses its work on your Google profile: posts, replies, photos and profile updates. Verifying is done on Google, and FoundNearBy picks it up by itself afterwards.",
        },
      ],
      cta: { label: "Verify on Google", url: input.urls.verify },
    };
  }

  const sections: UpdateSection[] = [];

  const items = doneItems(input.done);
  sections.push({
    id: "done",
    title: "What FoundNearBy did",
    type: "list",
    items: items.length > 0 ? items : [`Nothing was sent to Google this ${period}.`],
    note: items.length > 0 ? null : "When you approve drafts, they appear here once they are sent.",
  });

  if (input.performance) {
    const word = period;
    sections.push({
      id: "numbers",
      title: "How customers found you",
      type: "rows",
      rows: [
        { label: "Phone calls", value: String(input.performance.calls.value), change: describeChange(input.performance.calls.value, input.performance.calls.previous, word) },
        { label: "Direction requests", value: String(input.performance.directions.value), change: describeChange(input.performance.directions.value, input.performance.directions.previous, word) },
        { label: "Website clicks", value: String(input.performance.websiteClicks.value), change: describeChange(input.performance.websiteClicks.value, input.performance.websiteClicks.previous, word) },
      ],
      note: "From your Google profile.",
    });
  } else {
    sections.push({
      id: "numbers",
      title: "How customers found you",
      type: "text",
      text: `Google has not shared your numbers for this ${period} yet. They usually arrive a few days late, and they will be in the next update.`,
    });
  }

  if (input.reviews) {
    const lines: string[] = [];
    if (input.reviews.newCount > 0) {
      lines.push(
        input.reviews.average !== null
          ? `${plural(input.reviews.newCount, "new review")}, averaging ${stars(input.reviews.average)}`
          : `${plural(input.reviews.newCount, "new review")}`
      );
    } else {
      lines.push(`No new reviews this ${period}`);
    }
    if (input.reviews.lowUnreplied > 0) {
      lines.push(`${plural(input.reviews.lowUnreplied, "review")} of 1 to 3 stars still need${input.reviews.lowUnreplied === 1 ? "s" : ""} your reply`);
    }
    if (input.reviews.unreplied > 0) {
      lines.push(`${plural(input.reviews.unreplied, "review")} in all ${input.reviews.unreplied === 1 ? "has" : "have"} no reply yet`);
    } else {
      lines.push("Every review has a reply");
    }
    sections.push({ id: "reviews", title: "Reviews", type: "list", items: lines, note: null });
  }

  if (input.score) {
    const change = input.score.change;
    sections.push({
      id: "score",
      title: "Local Visibility Score",
      type: "text",
      text:
        change === null || change === 0
          ? `${input.score.value} out of 100.`
          : `${input.score.value} out of 100, ${change > 0 ? `up ${change}` : `down ${-change}`} over the last week.`,
    });
  }

  if (input.phrases && input.phrases.length > 0) {
    sections.push({
      id: "phrases",
      title: "What people searched to find you",
      type: "rows",
      rows: input.phrases.map((phrase) => ({ label: phrase.keyword, value: phrase.label, change: null })),
      note: "Google lists a phrase once enough people searched it. Use these as ideas for posts.",
    });
  }

  if (input.waitingForOwner > 0) {
    sections.push({
      id: "waiting",
      title: "Waiting for you",
      type: "text",
      text: `${plural(input.waitingForOwner, "item")} ${input.waitingForOwner === 1 ? "is" : "are"} ready for your OK. Nothing goes to Google until you approve it.`,
    });
  }

  return {
    kind: input.kind,
    subject: subjectFor(input, doneCount),
    preheader:
      input.waitingForOwner > 0
        ? `${plural(input.waitingForOwner, "item")} waiting for your OK, and what we did on your Google profile.`
        : `What FoundNearBy did on your Google profile and how customers found you.`,
    headline: input.kind === "weekly" ? `Your week on Google` : `Your ${input.periodLabel} report`,
    intro: `${input.businessName}, ${input.periodLabel}.`,
    sections,
    cta:
      input.waitingForOwner > 0
        ? { label: "Open FoundNearBy to approve", url: input.urls.open }
        : { label: input.kind === "weekly" ? "Open FoundNearBy" : "See the full report", url: input.kind === "weekly" ? input.urls.open : input.urls.reports },
  };
}
