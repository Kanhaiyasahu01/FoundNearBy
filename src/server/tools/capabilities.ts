import "server-only";

import type { ToolsCapabilityFlags } from "@/components/app/tools-catalog";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { getLocalIntelRuntime } from "@/server/local-intel-app/runtime";
import { isDemoEnabled } from "@/server/demo/config";
import { canUseWebsiteTool } from "@/server/website/tool-policy";

/**
 * Snapshot of which Tools features the configured listing backend supports.
 * Reads env/config only (no network, no DB), so the nav and the Home quick
 * access grid can both call it without a cache and always agree on what is
 * visible. Provider off (fail closed) means every GBP-backed tool is hidden.
 */
export function readToolsCapabilities(): ToolsCapabilityFlags {
  const provider = getGbpProvider();
  const caps = provider?.capabilities();
  return {
    posts: caps?.posts === "supported",
    media: caps?.media === "supported",
    gbpConfigured: provider !== null,
    // Off in production, where the agent suggests the website itself.
    websiteTool: canUseWebsiteTool(),
    // On only when a Local Intelligence data provider is configured (reads settings, no network).
    mapsRanking: getLocalIntelRuntime() !== null || isDemoEnabled(),
  };
}
