import { normalizeTag } from "@/server/media/drip-model";

/** What the picker needs to know about a photo already on the listing. */
export type PickablePhoto = {
  /** The photo's Google resource name. */
  id: string;
  url: string;
  /** Google's category for it ("PRODUCT", "EXTERIOR"), or null when unknown. */
  category: string | null;
  /** The owner's private tag, or null. */
  tag: string | null;
};

/** The order photos suit a post in: things customers buy, then the work, then the place, then people. */
const CATEGORY_ORDER = ["PRODUCT", "AT_WORK", "EXTERIOR", "INTERIOR", "TEAMS", "COMMON_AREA", "ADDITIONAL"] as const;
/** One listing has a single cover and a single logo photo; neither makes a good post picture. */
const NOT_FOR_POSTS = new Set(["COVER", "PROFILE", "LOGO"]);
/** Tags that only describe a photo, so it suits any post. Any other tag ("diwali") is an occasion and the photo is kept for posts about it. */
const GENERIC_TAGS = new Set(["product", "products", "team", "shop", "store", "new arrival"]);

function categoryRank(category: string | null): number {
  const index = CATEGORY_ORDER.findIndex((c) => c === category);
  return index === -1 ? CATEGORY_ORDER.length : index;
}

/**
 * The owner's own tag that a post's topic names, so a "diwali offer" post finds the photos tagged
 * "diwali". A tag matches when every word of it appears in the topic. The longest match wins; null
 * when no tag fits (or there is no topic). Pure.
 */
export function matchingTag(topic: string | null | undefined, tags: readonly (string | null)[]): string | null {
  const normalized = normalizeTag(topic ?? "");
  if (!normalized) return null;
  const words = new Set(normalized.split(" "));
  const candidates = [...new Set(tags.filter((t): t is string => Boolean(t)))]
    .filter((tag) => tag.split(" ").every((word) => words.has(word)))
    .sort((a, b) => b.length - a.length);
  return candidates[0] ?? null;
}

/**
 * Choose a different photo for each of `count` posts from the owner's photos already on Google.
 * Photos used in an earlier post are skipped, so posts do not repeat a picture; photos tagged for the
 * topic come first, then by how well the kind of photo suits a post; the cover and logo are never
 * used. A post with nothing left to pick gets null, which means "ask the owner for a photo". Pure.
 */
export function chooseDraftPhotos(input: {
  count: number;
  candidates: readonly PickablePhoto[];
  /** Google names of photos already used in a post. */
  usedNames: ReadonlySet<string>;
  /** The tag the topic names, if any (see `matchingTag`). */
  wantedTag: string | null;
  /**
   * True when the posts have a topic of their own ("diwali offer"). Then only a photo tagged for it
   * fits: an unrelated picture would be worse than asking the owner for the right one.
   */
  hasTopic: boolean;
}): (PickablePhoto | null)[] {
  const pool = input.candidates
    .filter((photo) => !input.usedNames.has(photo.id) && !NOT_FOR_POSTS.has(photo.category ?? ""))
    .map((photo, order) => ({ photo, order }))
    .sort((a, b) => {
      const tagged = Number(b.photo.tag === input.wantedTag && input.wantedTag !== null) - Number(a.photo.tag === input.wantedTag && input.wantedTag !== null);
      return tagged || categoryRank(a.photo.category) - categoryRank(b.photo.category) || a.order - b.order;
    })
    .map((entry) => entry.photo);

  // With a topic, only a photo tagged for it fits. Without one, any photo that is not kept for an occasion.
  const usable = input.hasTopic
    ? pool.filter((photo) => input.wantedTag !== null && photo.tag === input.wantedTag)
    : pool.filter((photo) => photo.tag === null || GENERIC_TAGS.has(photo.tag));
  return Array.from({ length: input.count }, (_, i) => usable[i] ?? null);
}
