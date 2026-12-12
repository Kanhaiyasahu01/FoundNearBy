/** The website builder's pure rules: the templates, the shape of the words, and what may be published. */

import { z } from "zod";
import { checkPackRules } from "@/server/guardrails/packs";
import type { GuardrailPack } from "@/server/guardrails/types";

/** The looks a website can take. */
export const TEMPLATE_IDS = ["sky", "warm", "bold", "calm"] as const;
/** One of the looks. */
export type TemplateId = (typeof TEMPLATE_IDS)[number];

/** What the owner sees when choosing a look. */
export const TEMPLATES: Record<TemplateId, { name: string; goodFor: string; swatch: string }> = {
  sky: { name: "Sky", goodFor: "Shops and services", swatch: "linear-gradient(160deg,#0a2463,#2970f6)" },
  warm: { name: "Warm", goodFor: "Cafés, bakeries, restaurants", swatch: "linear-gradient(160deg,#fbf3e6,#c8622d)" },
  bold: { name: "Bold", goodFor: "Gyms, salons, studios", swatch: "linear-gradient(160deg,#0c0c0c,#d7ff3f)" },
  calm: { name: "Calm", goodFor: "Clinics and professionals", swatch: "linear-gradient(160deg,#eef8f6,#0f766e)" },
};

/** Whether a form value names a template. */
export function isTemplateId(value: unknown): value is TemplateId {
  return typeof value === "string" && (TEMPLATE_IDS as readonly string[]).includes(value);
}

const line = (max: number) => z.string().trim().min(1).max(max);

/** The marketing words of a site; facts are never stored with them. */
export const siteContentSchema = z.object({
  headline: line(70),
  subheadline: line(180),
  about: line(600),
  services: z.array(z.object({ name: line(60), description: z.string().trim().max(200) })).max(6),
});
/** The words of one site. */
export type SiteContent = z.infer<typeof siteContentSchema>;

/** The public facts the words are written from. */
export type ContentFacts = { businessName: string; category: string; city: string | null; services: readonly string[] };

/** Words written without any model, from facts alone. */
export function templateContent({ businessName, category, city, services }: ContentFacts): SiteContent {
  const where = city ? ` in ${city}` : "";
  return {
    headline: businessName.slice(0, 70),
    subheadline: `${category}${where}. Call us or drop by.`.slice(0, 180),
    about: `${businessName} is a ${category.toLowerCase()}${where}. Get in touch to ask about what we offer, check our hours and find your way to us.`.slice(0, 600),
    services: services.slice(0, 6).map((name) => ({ name: name.slice(0, 60), description: "" })),
  };
}

/** Claims a site must never invent for the owner: superlatives, guarantees, years, counts, prices and awards. */
const OVERCLAIM = /(\d|\bbest\b|#\s*1|\btop\b|\bleading\b|\bguarantee|\bcheapest\b|\baward|\bcertified\b|\btrusted by\b)/i;

/**
 * Keep each AI field only if it claims nothing the owner did not say; otherwise use the plain one. Services are
 * the owner's own list: the model may only describe them, never add one. With no list, it gets no say.
 */
export function checkedContent(draft: SiteContent, facts: ContentFacts, pack: GuardrailPack): SiteContent {
  const plain = templateContent(facts);
  // The business's own name may hold digits ("24 Seven Pharmacy"); it is not a claim.
  const safe = (text: string) => {
    const rest = text.split(facts.businessName).join(" ");
    return !OVERCLAIM.test(rest) && checkPackRules({ text: rest, pack, subject: "post" }).length === 0;
  };
  const pick = (value: string, fallback: string, max: number) => {
    const text = value.trim();
    return text && text.length <= max && safe(text) ? text : fallback;
  };
  return {
    headline: pick(draft.headline, plain.headline, 70),
    subheadline: pick(draft.subheadline, plain.subheadline, 180),
    about: pick(draft.about, plain.about, 600),
    services: plain.services.map((service) => {
      const written = draft.services.find((s) => s.name.trim().toLowerCase() === service.name.toLowerCase());
      return { name: service.name, description: pick(written?.description ?? "", "", 200) };
    }),
  };
}

/** A readable address for the site: the name in lowercase words plus a short tail so two shops never clash. */
export function slugFor(businessName: string, businessId: string): string {
  const base = businessName
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return `${base || "business"}-${businessId.slice(-6).toLowerCase()}`;
}
