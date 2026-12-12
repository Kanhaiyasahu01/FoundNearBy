import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import {
  GBP_OAUTH_COOKIE,
  GBP_OAUTH_COOKIE_PATH,
} from "@/server/channels/gbp/oauth/pending-cookie";
import { completeGbpOAuthCallback } from "@/server/channels/gbp/oauth/callback";

/**
 * Landing point of the GBP consent screen for whichever backend is active
 * (the active backend's `*_OAUTH_REDIRECT_URI` must point here). Thin on
 * purpose: read the single-use cookie, delegate to the domain module,
 * redirect to a same-site path.
 */
export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const pending = cookieStore.get(GBP_OAUTH_COOKIE)?.value;
  // Single use: a replayed callback finds no cookie and is rejected.
  cookieStore.set(GBP_OAUTH_COOKIE, "", {
    path: GBP_OAUTH_COOKIE_PATH,
    maxAge: 0,
  });

  redirect(
    await completeGbpOAuthCallback({
      params: request.nextUrl.searchParams,
      pending,
    })
  );
}
