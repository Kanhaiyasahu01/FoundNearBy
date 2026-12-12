import { NextResponse } from "next/server";
import { hasRole, UserRole } from "@/server/auth/roles";
import { getSessionUser } from "@/server/auth/session";
import { getWorkspace } from "@/server/business/access";
import { loadPostDraftProgress } from "@/server/posts/draft-status";
import { parseDraftBatch } from "@/server/posts/draft-status-model";
import { createDraftProgressStream } from "@/server/posts/draft-status-stream";

/**
 * SSE feed of one AI drafting request's progress (`?batch=<uuid>`). Auth and
 * tenant scope come from the session, never from the query: the business id is
 * the signed-in owner's active business, and the batch id only selects among
 * that business's own requests.
 */
export async function GET(request: Request): Promise<Response> {
  const user = await getSessionUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (!hasRole(user.role, [UserRole.OWNER, UserRole.AGENCY])) {
    return new NextResponse(null, { status: 403 });
  }

  const batch = parseDraftBatch(
    new URL(request.url).searchParams.get("batch") ?? undefined
  );
  if (!batch) return new NextResponse(null, { status: 400 });

  const workspace = await getWorkspace();
  const businessId = workspace?.business?.id;
  if (!businessId) return new NextResponse(null, { status: 404 });

  const stream = createDraftProgressStream({
    load: () => loadPostDraftProgress(businessId, batch),
    signal: request.signal,
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Stop reverse proxies (nginx / Coolify's Traefik) from buffering frames.
      "X-Accel-Buffering": "no",
    },
  });
}
