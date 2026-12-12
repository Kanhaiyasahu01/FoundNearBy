import { reviewRequestAppOrigin } from "@/server/reputation/url-helpers";

/**
 * Absolute public enquiry page URL for one token (`/c/{token}`). Reuses the
 * same app-origin rules as review-request short links.
 */
export function enquiryPublicUrl(
  token: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  return `${reviewRequestAppOrigin(env)}/c/${encodeURIComponent(token)}`;
}

/**
 * FoundNearBy path that counts a WhatsApp click then redirects to wa.me.
 */
export function enquiryWhatsAppClickPath(token: string): string {
  return `/c/${encodeURIComponent(token)}/wa`;
}
