import "server-only";

import { readCloudinaryConfig } from "@/server/images/cloudinary/config";
import { CloudinaryImageStore } from "@/server/images/cloudinary/store";
import type { ImageStore } from "@/server/images/types";

/**
 * The ONLY place that reads `IMAGE_STORE`. Returns null (uploads off, paste a
 * link still works) when it is unset, unknown, or the chosen backend's config
 * is missing or partial. Swapping Cloudinary for S3/R2 later is a new case
 * here plus env; no product code changes.
 */
export function getImageStore(
  env: Record<string, string | undefined> = process.env
): ImageStore | null {
  switch (env.IMAGE_STORE?.trim().toLowerCase()) {
    case "cloudinary": {
      const config = readCloudinaryConfig(env);
      return config ? new CloudinaryImageStore(config) : null;
    }
    default:
      return null;
  }
}
