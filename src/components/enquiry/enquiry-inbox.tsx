import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { LeadCard } from "@/components/enquiry/lead-card";
import { ReviewRequestCopy } from "@/components/tools/review-request-copy";
import { ReviewRequestQr } from "@/components/tools/review-request-qr";
import { primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { isLlmConfigured } from "@/server/llm/config";
import { needsOnboarding } from "@/server/business/progress";
import {
  disableEnquiryLinkAction,
  enableEnquiryLinkAction,
} from "@/server/enquiries/actions";
import { getEnquiryLink, listLeads } from "@/server/enquiries/store";

type EnquiryInboxProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Owner Tools page: turn the public enquiry page on/off, share QR/link, and
 * work the inbox. Two parallel reads after authz (link + leads).
 */
export async function EnquiryInbox({ searchParams }: EnquiryInboxProps = {}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }
  const business = workspace.business;

  const params = searchParams ? await searchParams : {};
  const [link, leads] = await Promise.all([
    getEnquiryLink(business.id),
    listLeads(business.id),
  ]);

  const notice =
    params.enabled === "1"
      ? "Enquiry page is on. Share the link or QR."
      : params.disabled === "1"
        ? "Enquiry page is off. Visitors get a 404 until you turn it back on."
        : null;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link
        href="/tools"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-muted active:text-ink"
      >
        <ArrowLeftIcon className="size-4" />
        Tools
      </Link>

      <PageIntro
        eyebrow="Grow"
        title="Enquiries"
        description="A shareable page for calls, WhatsApp, and form enquiries — no website needed. A WhatsApp tap is not counted as a lead."
      />

      {notice ? (
        <p
          role="status"
          className="mt-5 rounded-xl bg-paper-deep px-4 py-3 text-sm font-medium text-ink"
        >
          {notice}
        </p>
      ) : null}

      <section className="mt-6 rounded-3xl border border-line bg-card p-5">
        <h2 className="font-display text-lg font-semibold text-ink">
          Your enquiry page
        </h2>
        {link?.enabled ? (
          <div className="mt-4 flex flex-col items-center gap-4">
            <ReviewRequestQr url={link.publicUrl} />
            <p className="w-full break-all rounded-2xl bg-paper-deep px-4 py-3 text-center text-sm font-medium text-ink">
              {link.publicUrl}
            </p>
            <ReviewRequestCopy url={link.publicUrl} />
            <form action={disableEnquiryLinkAction} className="w-full">
              <SubmitButton
                pendingLabel="Turning off…"
                className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line text-sm font-semibold text-ink"
              >
                Turn off enquiry page
              </SubmitButton>
            </form>
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-sm text-brand-muted">
              {link
                ? "The page is off. Turn it on to accept enquiries again (same link)."
                : "Turn on a public page customers can open from a QR, WhatsApp status, or Instagram bio."}
            </p>
            <form action={enableEnquiryLinkAction} className="mt-4">
              <SubmitButton
                pendingLabel="Turning on…"
                className={`${primaryButtonClass} w-full`}
              >
                Turn on enquiry page
              </SubmitButton>
            </form>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="font-display text-lg font-semibold text-ink">Inbox</h2>
        {leads.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
            No enquiries yet. Share the page after you turn it on.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {leads.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                businessName={business.name}
                aiOn={isLlmConfigured()}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
