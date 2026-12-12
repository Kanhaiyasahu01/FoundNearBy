import { z } from "zod";
import { normalizePhone } from "@/server/business/contact-format";

/** Longest customer name we store. */
export const LEAD_NAME_MAX = 80;
/** Longest free-text message on an enquiry. */
export const LEAD_MESSAGE_MAX = 500;
/** Longest service label copied from the business's list. */
export const LEAD_SERVICE_MAX = 120;

/** Strip control characters so stored messages stay printable. */
function stripControls(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

/**
 * Public enquiry form body. Phone must normalise to E.164; consent must be
 * true. Service is optional and must be one of the names the page offered
 * (checked at the action with the business's list).
 */
export const enquiryFormSchema = z.object({
  name: z
    .string()
    .transform(stripControls)
    .pipe(
      z
        .string()
        .min(2, "Enter your name")
        .max(LEAD_NAME_MAX, `Keep the name under ${LEAD_NAME_MAX} characters`)
    ),
  phone: z
    .string()
    .trim()
    .transform((raw, ctx) => {
      const normalized = normalizePhone(raw);
      if (!normalized) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a valid phone number, e.g. 98765 43210",
        });
        return z.NEVER;
      }
      return normalized;
    }),
  message: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => {
      if (v == null) return null;
      const cleaned = stripControls(v);
      return cleaned.length > 0 ? cleaned : null;
    })
    .pipe(z.string().max(LEAD_MESSAGE_MAX).nullable()),
  serviceName: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => {
      if (v == null) return null;
      const cleaned = stripControls(v);
      return cleaned.length > 0 ? cleaned.slice(0, LEAD_SERVICE_MAX) : null;
    }),
  consent: z
    .union([z.literal("on"), z.literal("true"), z.literal("1"), z.boolean()])
    .transform((v) => v === true || v === "on" || v === "true" || v === "1")
    .refine((v) => v === true, {
      message: "Agree so the business can contact you about this enquiry",
    }),
});

export type EnquiryFormInput = z.infer<typeof enquiryFormSchema>;
