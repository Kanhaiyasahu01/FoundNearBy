import { MessageCircleIcon } from "lucide-react";
import { getHelpWhatsappUrl } from "@/server/support/help-link";

/**
 * "Help me set up" — opens WhatsApp to the FoundNearBy team. v1 is a plain link
 * (no assisted-onboarding mode). Renders nothing when no support number is
 * configured, so we never show a button that goes nowhere.
 */
export function HelpButton() {
  const href = getHelpWhatsappUrl();
  if (!href) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mx-auto mt-6 flex min-h-11 w-full max-w-xl items-center justify-center gap-2 rounded-full border border-line bg-card px-5 text-sm font-semibold text-ink transition active:bg-lime/30"
    >
      <MessageCircleIcon className="size-4" />
      Help me set up on WhatsApp
    </a>
  );
}
