/** You against the businesses that outrank you: pure rules over numbers already bought by a scan. No I/O, no cost. */

import type { CompetitorView } from "@/server/local-intel-app/view-model";

/** What we know about the owner's own listing, from their synced reviews and profile. */
export type OwnStanding = { rating: number | null; reviewCount: number; unanswered: number; category: string };

/** One side of the comparison table. */
export type Standing = { name: string; rating: number | null; reviewCount: number | null; category: string | null; beatsYouAt: number | null };

/** One thing to do, with the screen where it is done. */
export type CompetitorStep = { id: "reviews" | "rating" | "replies" | "category" | "visibility"; title: string; why: string; href: string };

export type CompetitorAnalysis = {
  you: Standing;
  rivals: Standing[];
  /** The middle value of the compared rivals, so one giant does not set the target. Null when none shows it. */
  typical: { rating: number | null; reviewCount: number | null };
  steps: CompetitorStep[];
};

/** How many rivals are compared. */
export const COMPARED_RIVALS = 3;

function median(values: readonly (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (known.length === 0) return null;
  const middle = Math.floor(known.length / 2);
  return known.length % 2 ? known[middle]! : (known[middle - 1]! + known[middle]!) / 2;
}

/** Compare the owner with the rivals that outrank them most. Every sentence comes from a number shown on the screen. */
export function analyzeCompetitors(own: OwnStanding, rows: readonly CompetitorView[]): CompetitorAnalysis | null {
  const top = rows.filter((row) => row.beatsYouAt > 0).slice(0, COMPARED_RIVALS);
  if (top.length === 0) return null;
  const rivals = top.map((row) => ({
    name: row.name ?? `Competitor …${row.shortId}`,
    rating: row.rating,
    reviewCount: row.reviewCount,
    category: row.category,
    beatsYouAt: row.beatsYouAt,
  }));
  const rating = median(rivals.map((r) => r.rating));
  const count = median(rivals.map((r) => r.reviewCount));
  const typical = { rating: rating === null ? null : Math.round(rating * 10) / 10, reviewCount: count === null ? null : Math.round(count) };

  const steps: CompetitorStep[] = [];
  if (typical.reviewCount !== null && typical.reviewCount > own.reviewCount) {
    steps.push({
      id: "reviews",
      title: "Ask more customers for a review",
      why: `The businesses above you typically have ${typical.reviewCount} reviews. You have ${own.reviewCount}.`,
      href: "/tools/reviews",
    });
  }
  if (typical.rating !== null && own.rating !== null && typical.rating - own.rating >= 0.1) {
    steps.push({
      id: "rating",
      title: "Lift your star rating",
      why: `They typically rate ${typical.rating.toFixed(1)}. You rate ${own.rating.toFixed(1)}. Ask your happiest customers first.`,
      href: "/tools/reviews",
    });
  }
  if (own.unanswered > 0) {
    steps.push({
      id: "replies",
      title: "Reply to your waiting reviews",
      why: `${own.unanswered} ${own.unanswered === 1 ? "review has" : "reviews have"} no reply yet.`,
      href: "/reviews",
    });
  }
  const mine = own.category.trim().toLowerCase();
  const others = rivals.map((r) => r.category?.trim()).filter((c): c is string => Boolean(c) && c!.toLowerCase() !== mine);
  if (others.length >= 2) {
    steps.push({
      id: "category",
      title: "Check your main category",
      why: `${others.length} of them are listed as “${others[0]}”. You are listed as “${own.category}”. Change it only if it fits what you do.`,
      href: "/tools/business",
    });
  }
  steps.push({
    id: "visibility",
    title: "Keep your profile active",
    why: `${rivals[0]!.name} ranks above you at ${rivals[0]!.beatsYouAt} map points. A complete profile with recent posts and photos is what you control.`,
    href: "/tools/score",
  });

  return {
    you: { name: "You", rating: own.rating, reviewCount: own.reviewCount, category: own.category, beatsYouAt: null },
    rivals,
    typical,
    steps,
  };
}
