import { NextResponse } from "next/server";
import {
  loadEnquiryWhatsAppTarget,
  recordWhatsAppClick,
} from "@/server/enquiries/store";

type RouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * Guest WhatsApp click: count the interest signal, then 302 to wa.me.
 * Never creates a Lead. Unknown token or no WhatsApp number → 404.
 */
export async function GET(
  _request: Request,
  context: RouteContext
): Promise<Response> {
  const { token } = await context.params;
  const target = await loadEnquiryWhatsAppTarget(token);
  if (!target) {
    return new NextResponse("WhatsApp link not found.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  try {
    await recordWhatsAppClick(target.businessId);
  } catch (error) {
    console.error("recordWhatsAppClick failed", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }

  return NextResponse.redirect(target.whatsappUrl, 302);
}
