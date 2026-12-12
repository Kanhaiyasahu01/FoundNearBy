import { z } from "zod";

/**
 * The button on a Google post: the buttons Google offers (`CallToAction.ActionType`) in the order the
 * composer lists them. CALL has no link (Google dials the listing's own number, so the listing needs a
 * phone); every other button needs a link. Google ignores the button on an OFFER post. Pure.
 */
export const POST_BUTTONS = ["CALL", "BOOK", "ORDER", "SHOP", "SIGN_UP", "LEARN_MORE"] as const;
/** One of the post buttons. */
export type PostButton = (typeof POST_BUTTONS)[number];

/** The zod enum for a stored button type. */
export const postButtonSchema = z.enum(POST_BUTTONS);

/** What the owner sees on each button. */
export const POST_BUTTON_LABEL: Record<PostButton, string> = {
  CALL: "Call now",
  BOOK: "Book",
  ORDER: "Order online",
  SHOP: "Shop",
  SIGN_UP: "Sign up",
  LEARN_MORE: "Learn more",
};

/** Whether a button needs a link. Only CALL does not. */
export function buttonNeedsLink(button: PostButton): boolean {
  return button !== "CALL";
}

/**
 * The button a stored post really has. A link with no type is a Learn more button, which is how posts
 * were stored before there were choices; CALL never keeps a link; no type and no link is no button.
 */
export function effectiveButton(input: {
  type?: PostButton | null;
  url?: string | null;
}): { type: PostButton; url: string | null } | null {
  const url = input.url?.trim() || null;
  const type = input.type ?? (url ? "LEARN_MORE" : null);
  if (!type) return null;
  return { type, url: type === "CALL" ? null : url };
}

/** Whether a stored type and link agree: CALL has no link, every other button has one. */
export function buttonAgrees(input: { type?: PostButton | null; url?: string | null }): boolean {
  if (!input.type) return true;
  const hasLink = Boolean(input.url?.trim());
  return input.type === "CALL" ? !hasLink : hasLink;
}

/**
 * Read the button fields of a form. A link with no choice is a Learn more button (what the old single
 * field did). CALL needs a phone number on the listing. An OFFER post gets no button because Google
 * ignores it. Returns the button to store or the message to show the owner.
 */
export function parseButtonForm(input: {
  rawType: unknown;
  rawUrl: unknown;
  topicType: "STANDARD" | "EVENT" | "OFFER";
  hasPhone: boolean;
}): { ok: true; type: PostButton | null; url: string | null } | { ok: false; error: string } {
  if (input.topicType === "OFFER") return { ok: true, type: null, url: null };
  const url = typeof input.rawUrl === "string" && input.rawUrl.trim() ? input.rawUrl.trim() : null;
  const chosen = typeof input.rawType === "string" ? input.rawType.trim() : "";
  if (!chosen || chosen === "NONE") {
    return url ? { ok: true, type: "LEARN_MORE", url } : { ok: true, type: null, url: null };
  }
  const parsed = postButtonSchema.safeParse(chosen);
  if (!parsed.success) return { ok: false, error: "Pick a button from the list" };
  if (parsed.data === "CALL") {
    if (!input.hasPhone) {
      return { ok: false, error: "Add a phone number to your profile to use the Call button" };
    }
    return { ok: true, type: "CALL", url: null };
  }
  if (!url) return { ok: false, error: `Add the link for the ${POST_BUTTON_LABEL[parsed.data]} button` };
  return { ok: true, type: parsed.data, url };
}

/** The button a drafted post starts with: Call when the listing has a phone, otherwise none. The owner can change it. */
export function defaultButton(hasPhone: boolean): PostButton | null {
  return hasPhone ? "CALL" : null;
}
