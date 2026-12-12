/**
 * The Tools "Website" test tool starts a website build on demand, so a tester can run it again and again.
 * In production the agent suggests the website by itself (about three days after onboarding), so the tool is
 * off there. Pure rules; the page and the server action both re-check them, so hiding the tile is never the
 * only protection.
 */

type WebsiteToolEnv = {
  NODE_ENV?: string;
  /** "on" or "off" decides either way; anything else follows NODE_ENV. */
  WEBSITE_TOOL?: string;
};

/**
 * On everywhere except production, where it is off. `WEBSITE_TOOL=on` turns it on in production (a staging
 * check) and `WEBSITE_TOOL=off` turns it off in development. A typo changes nothing.
 */
export function canUseWebsiteTool(env: WebsiteToolEnv = process.env): boolean {
  const override = env.WEBSITE_TOOL?.trim().toLowerCase();
  if (override === "on") return true;
  if (override === "off") return false;
  return env.NODE_ENV !== "production";
}
