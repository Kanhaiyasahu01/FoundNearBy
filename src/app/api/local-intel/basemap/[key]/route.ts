import { prisma } from "@/lib/prisma";
import { hasRole, UserRole } from "@/server/auth/roles";
import { getSessionUser } from "@/server/auth/session";
import { BASEMAP_KEY_PATTERN, getBasemap } from "@/server/local-intel";
import { LOCAL_INTEL_APP_REF } from "@/server/local-intel-app/runtime";

/** What a refusal looks like: no body, and never cached, so a later sign-in is not blocked by an earlier refusal. */
const refuse = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/**
 * One stored base map picture, as an image. The picture holds public map data only (no business name or id), but it is still
 * served only to a signed-in owner or agency. The key is checked against the one shape a key can have before it reaches the
 * database. The picture never changes for a key, so it is cached by the browser for a year. The headers stop the file from being
 * run as anything but an image even if someone opens it directly: no scripts, no type guessing, sandboxed.
 */
export async function GET(_request: Request, context: { params: Promise<{ key: string }> }): Promise<Response> {
  const user = await getSessionUser();
  if (!user) return refuse(401);
  if (!hasRole(user.role, [UserRole.OWNER, UserRole.AGENCY])) return refuse(403);

  const { key } = await context.params;
  if (!BASEMAP_KEY_PATTERN.test(key)) return refuse(404);
  const picture = await getBasemap(prisma, LOCAL_INTEL_APP_REF, key);
  if (picture === null) return refuse(404);

  return new Response(picture.svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
