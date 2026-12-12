/**
 * Stable agent kind ids. Used on `AgentRun.kind` and never as free-form prompts.
 * Add a new constant when a new agent ships — do not invent strings inline.
 */
export const AGENT_KIND = {
  /** Draft a reply to one Google review (Reputation Agent). */
  REPUTATION_REVIEW_REPLY: "reputation.review_reply",
  /** Draft a GBP listing description from canonical profile facts. */
  GBP_PROFILE_DESCRIPTION: "gbp.profile_description",
  /** Draft one or more varied Google local posts from canonical business facts. */
  GBP_POST_DRAFTS: "gbp.post_drafts",
  /** Draft short descriptions for the owner's services from their own facts only. */
  GBP_SERVICE_DESCRIPTIONS: "gbp.service_descriptions",
  /** Suggest Google attributes the owner's own profile text already supports (never "no", never owner-only). */
  GBP_ATTRIBUTE_SUGGESTIONS: "gbp.attribute_suggestions",
  /** Point at the services Google lists for the category that the owner's own text clearly says they offer. */
  GBP_SERVICE_SUGGESTIONS: "gbp.service_suggestions",
  /** Read opening hours the owner typed in their own words into the weekly grid (never invents hours). */
  GBP_HOURS_PARSE: "gbp.hours_parse",
  /** Draft a reply template body or an enquiry reply for the owner to edit and use (never sent by itself). */
  OWNER_TEXT_DRAFT: "owner.text_draft",
  /** Words for a poster and video made from one review. */
  PROMO_SCRIPT: "promo.script",
  SITE_CONTENT: "site.content",
} as const;

export type AgentKind = (typeof AGENT_KIND)[keyof typeof AGENT_KIND];
