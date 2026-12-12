/**
 * True when the path belongs to the Tools tab's own pages (hub, audit, or future `/tools/u/*`).
 * Product feature outlets like `/tools/actions` stay false so Home deep links
 * do not light the Tools tab.
 */
export function isUtilityToolsPath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === "/tools") return true;
  if (pathname === "/tools/audit" || pathname.startsWith("/tools/audit/")) {
    return true;
  }
  if (pathname === "/tools/u" || pathname.startsWith("/tools/u/")) {
    return true;
  }
  return false;
}
