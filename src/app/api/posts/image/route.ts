import { NextResponse } from "next/server";
import { hasRole, UserRole } from "@/server/auth/roles";
import { getSessionUser } from "@/server/auth/session";
import { getWorkspace } from "@/server/business/access";
import { IMAGE_MAX_BYTES } from "@/server/images/validate";
import { uploadPostImage } from "@/server/images/upload";

/** Multipart overhead allowance on top of the largest accepted photo. */
const BODY_LIMIT = IMAGE_MAX_BYTES + 64 * 1024;

function json(body: Record<string, unknown>, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * Upload one post photo (`multipart/form-data`, field `file`). A route handler
 * rather than a server action so large bodies aren't squeezed through the
 * action body limit. Identity and tenant come from the session; the request
 * only supplies bytes. Same-origin only (rejects a foreign `Origin`).
 */
export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) {
    return json({ error: "Forbidden" }, 403);
  }

  const user = await getSessionUser();
  if (!user) return json({ error: "Sign in to upload photos" }, 401);
  if (!hasRole(user.role, [UserRole.OWNER, UserRole.AGENCY])) {
    return json({ error: "Forbidden" }, 403);
  }

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > BODY_LIMIT) {
    return json({ error: "That photo is over 5 MB. Pick a smaller one." }, 413);
  }

  const workspace = await getWorkspace();
  const businessId = workspace?.business?.id;
  if (!businessId) return json({ error: "Finish setting up your business first" }, 404);

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return json({ error: "Send the photo as a file" }, 400);
  }
  if (!(file instanceof File)) return json({ error: "Choose a photo to upload" }, 400);
  if (file.size > IMAGE_MAX_BYTES) {
    return json({ error: "That photo is over 5 MB. Pick a smaller one." }, 413);
  }

  const result = await uploadPostImage(
    businessId,
    new Uint8Array(await file.arrayBuffer())
  );
  if (!result.ok) return json({ error: result.error }, result.status);
  return json({ image: result.image }, 201);
}
