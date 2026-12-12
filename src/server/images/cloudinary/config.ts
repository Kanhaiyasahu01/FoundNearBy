import "server-only";

/** Cloudinary API host. A constant on purpose: no env override, so a stray variable can never redirect uploads (or the API secret) elsewhere. */
export const CLOUDINARY_API_HOST = "https://api.cloudinary.com";

/** Cloudinary credentials, all server-only. */
export type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  /** Bound every upload so a slow CDN cannot hang the owner's request. */
  timeoutMs: number;
};

const CLOUD_NAME = /^[a-z0-9][a-z0-9_-]{1,62}$/i;
const API_KEY = /^\d{6,32}$/;

/**
 * Read Cloudinary settings from env. Fails closed: any missing or malformed
 * value returns null, so uploads are simply off (paste-a-link still works) and
 * we never fall back to another credential.
 */
export function readCloudinaryConfig(
  env: Record<string, string | undefined> = process.env
): CloudinaryConfig | null {
  const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  if (!CLOUD_NAME.test(cloudName) || !API_KEY.test(apiKey)) return null;
  return { cloudName, apiKey, apiSecret, timeoutMs: 20_000 };
}
