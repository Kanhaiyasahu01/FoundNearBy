import { z } from "zod";
import { BusinessType } from "@/generated/prisma/enums";
import { normalizeGoogleProfileUrl } from "@/server/channels/google-url";
import {
  parseRegularHours,
  serializeRegularHours,
} from "@/server/business/hours";
import { normalizePhone, normalizeWebsite } from "@/server/business/contact-format";

/** Empty form inputs mean "not provided" — never store empty strings. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .transform((value) => (value === "" ? undefined : value));

const optionalPhone = (label: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return undefined;
      const normalized = normalizePhone(value);
      if (!normalized) {
        ctx.addIssue({
          code: "custom",
          message: `Enter a valid ${label} number, e.g. 98765 43210`,
        });
        return z.NEVER;
      }
      return normalized;
    });

const optionalWebsite = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === "") return undefined;
    const normalized = normalizeWebsite(value);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid website, e.g. mysalon.in",
      });
      return z.NEVER;
    }
    return normalized;
  });

const optionalGoogleProfileUrl = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === "") return undefined;
    const normalized = normalizeGoogleProfileUrl(value);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Paste a Google Maps or Google Business Profile link",
      });
      return z.NEVER;
    }
    return normalized;
  });

const optionalEmail = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === "") return undefined;
    if (!z.email().safeParse(value).success) {
      ctx.addIssue({ code: "custom", message: "Enter a valid email address" });
      return z.NEVER;
    }
    return value.toLowerCase();
  });

/** Trim, drop blanks, and de-duplicate case-insensitively, keeping order. */
const serviceListOf = (maxName: number, maxCount: number) =>
  z
    .array(z.string())
    .transform((items) => {
      const seen = new Set<string>();
      const unique: string[] = [];
      for (const item of items) {
        const name = item.trim().replace(/\s+/g, " ");
        const key = name.toLowerCase();
        if (name && !seen.has(key)) {
          seen.add(key);
          unique.push(name);
        }
      }
      return unique;
    })
    .pipe(
      z
        .array(z.string().max(maxName, `Keep each service under ${maxName} characters`))
        .min(1, "Add at least one service")
        .max(maxCount, `You can add up to ${maxCount} services`)
    );

const serviceList = serviceListOf(80, 30);

const nameField = z
  .string()
  .trim()
  .min(2, "Enter your business name")
  .max(120, "Keep the name under 120 characters");

const categoryField = z
  .string()
  .trim()
  .min(2, "Pick or type what kind of business this is")
  .max(80, "Keep the category under 80 characters");

const typeField = z.enum(BusinessType, {
  error: "Choose how customers reach you",
});

const cityField = z
  .string()
  .trim()
  .min(2, "Enter your city")
  .max(80, "Keep the city under 80 characters");

/** Fields shared by the full profile editor and the Google import review. */
const profileCoreFields = {
  name: nameField,
  category: categoryField,
  type: typeField,
  city: cityField,
  locality: optionalText(80),
};

/** Step 4 requires only ONE way to reach the business; everything else is optional. */
function requireOneContact<T extends { phone?: string; whatsapp?: string }>(
  value: T,
  ctx: z.RefinementCtx
) {
  if (!value.phone && !value.whatsapp) {
    ctx.addIssue({
      code: "custom",
      path: ["phone"],
      message: "Add a phone or WhatsApp number — either one is enough",
    });
  }
}

/** Manual step 1 — business name and city. Nothing else is needed to start. */
export const basicsSchema = z.object({ name: nameField, city: cityField });

/** Manual step 2 — what kind of business, how customers reach it, and services. */
export const offerSchema = z.object({
  category: categoryField,
  type: typeField,
  services: serviceList,
});

/** Manual step 3 — contact (one required) plus optional links. */
export const contactSchema = z
  .object({
    phone: optionalPhone("phone"),
    whatsapp: optionalPhone("WhatsApp"),
    website: optionalWebsite,
    googleProfileUrl: optionalGoogleProfileUrl,
  })
  .superRefine(requireOneContact);

/** Optional hours JSON from the phone editor; empty means clear canonical hours. */
const optionalRegularHours = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === "") return null;
    const hours = parseRegularHours(value);
    if (!hours) {
      ctx.addIssue({
        code: "custom",
        message: "Opening hours look invalid. Check each open day.",
      });
      return z.NEVER;
    }
    return serializeRegularHours(hours);
  });

/** Full profile edit on /business: required facts stay required, the rest is optional. */
export const profileSchema = z
  .object({
    ...profileCoreFields,
    description: optionalText(600),
    state: optionalText(80),
    postalCode: optionalText(12),
    address: optionalText(240),
    phone: optionalPhone("phone"),
    whatsapp: optionalPhone("WhatsApp"),
    email: optionalEmail,
    website: optionalWebsite,
    googleProfileUrl: optionalGoogleProfileUrl,
    services: serviceList,
    /** Serialized GbpRegularHours JSON, or null to clear. */
    regularHours: optionalRegularHours.optional(),
  })
  .superRefine(requireOneContact);

/**
 * What the owner can edit in FoundNearBy for a listing connected to Google (ADR 0031): only the
 * fields Google does not hold or that FoundNearBy owns. Name, description, website, phone, hours
 * and address belong to Google and are never read from the form. Services may be longer and more
 * numerous than the manual form allows, because the sync copies Google's own.
 */
export const connectedProfileSchema = z.object({
  category: categoryField,
  type: typeField,
  whatsapp: optionalPhone("WhatsApp"),
  email: optionalEmail,
  services: serviceListOf(140, 100),
});

export type BasicsInput = z.infer<typeof basicsSchema>;
export type ConnectedProfileInput = z.infer<typeof connectedProfileSchema>;
export type OfferInput = z.infer<typeof offerSchema>;
export type ContactInput = z.infer<typeof contactSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
