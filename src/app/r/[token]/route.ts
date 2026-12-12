import { NextResponse } from "next/server";
import { recordReviewRequestClick } from "@/server/reputation/review-request";

type RouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * Guest-reachable review-request short link. Records the click then redirects
 * to Google’s write-a-review URL. No app shell; no session required.
 */
export async function GET(
  _request: Request,
  context: RouteContext
): Promise<Response> {
  const { token } = await context.params;
  const result = await recordReviewRequestClick(token);

  if (result.ok) {
    return NextResponse.redirect(result.redirectUrl, 302);
  }

  if (result.reason === "no_place_id") {
    return new NextResponse(
      "This review link is not ready yet. Ask the business to reconnect Google so FoundNearBy can load their place id.",
      {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }
    );
  }

  return new NextResponse("Review link not found.", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
