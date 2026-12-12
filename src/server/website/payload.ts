import { z } from "zod";

/** Most characters of the owner's "Anything you want on it?" note. */
export const WEBSITE_INSTRUCTIONS_MAX = 500;

/** Where a website build request came from. `dev_tool` exists only where the Tools test tool is on. */
export const WEBSITE_SOURCES = ["agent", "owner_click", "dev_tool"] as const;
export type WebsiteSource = (typeof WEBSITE_SOURCES)[number];

/** Version of the business-details package the build reads (see `context-model.ts`). */
export const WEBSITE_CONTEXT_VERSION = 1;

/** Control characters and runs of blank space removed, then cut: the note is data for the builder, never markup. */
export function cleanInstructions(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const flat = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[ \t]+/g, " ").trim();
  if (!flat) return undefined;
  return flat.slice(0, WEBSITE_INSTRUCTIONS_MAX);
}

/**
 * What the proposal holds. Deliberately NOT the business details: those are read fresh when the build
 * runs, so an old read can never be what gets published.
 */
export const websitePayloadSchema = z.object({
  source: z.enum(WEBSITE_SOURCES),
  language: z.string().trim().min(2).max(10).default("en"),
  instructions: z.string().trim().max(WEBSITE_INSTRUCTIONS_MAX).optional(),
  contextVersion: z.literal(WEBSITE_CONTEXT_VERSION).default(WEBSITE_CONTEXT_VERSION),
});

export type WebsitePayload = z.infer<typeof websitePayloadSchema>;

/** The frozen copy the worker may run: the same shape, with the owner's final note. */
export const approvedWebsiteSchema = websitePayloadSchema;
export type ApprovedWebsite = WebsitePayload;

/** The one proposal key of a business: a re-check or a double tap can never make a second one. */
export function websiteActionKey(businessId: string): string {
  return `website:generate:${businessId}`;
}

/** A test run's own key: each run of the Tools test tool is its own action, so a tester can run it again and again. */
export function websiteDevRunKey(businessId: string, runId: string): string {
  return `website:generate:${businessId}:dev:${runId}`;
}

/** The recommendation key (one per business, whatever started the build). */
export function websiteRecommendationKey(businessId: string): string {
  return `website:generate:${businessId}`;
}
