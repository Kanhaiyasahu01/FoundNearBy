import "server-only";

import type { WebsiteBuilderProvider } from "@/server/website/provider/types";

/**
 * The configured website builder, or null (fail closed). Null today for every setting: the external website builder adapter is
 * slice B3 of the plan and does not exist yet, so `WEBSITE_BUILDER_ENABLED` alone cannot make a build "start".
 * When the adapter lands it is selected here from `WEBSITE_BUILDER_BASE_URL` and the service secret.
 */
export function getWebsiteBuilder(): WebsiteBuilderProvider | null {
  return null;
}
