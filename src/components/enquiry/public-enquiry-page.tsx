import { PhoneIcon } from "lucide-react";
import { Suspense } from "react";
import { EnquiryForm } from "@/components/enquiry/enquiry-form";
import { enquiryWhatsAppClickPath } from "@/server/enquiries/url";
import type { PublicEnquiryPage as PageData } from "@/server/enquiries/store";

type PublicEnquiryPageProps = {
  page: PageData;
  sent?: boolean;
  error?: string;
};

/**
 * Guest-facing mobile page: identity, Call / WhatsApp, enquiry form.
 * No app shell; no email shown. WhatsApp goes through /c/token/wa so we can
 * count the click without treating it as a lead.
 */
export function PublicEnquiryPageView({
  page,
  sent,
  error,
}: PublicEnquiryPageProps) {
  const place = [page.category, page.city].filter(Boolean).join(" · ");

  if (sent) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-10">
        <h1 className="font-display text-2xl font-semibold text-ink">
          Thanks — they got your enquiry
        </h1>
        <p className="mt-3 text-sm text-brand-muted">
          {page.businessName} will get back to you on the number you shared.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-lg px-4 py-8 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <p className="text-xs font-semibold tracking-wide text-brand-muted uppercase">
        FoundNearBy enquiry
      </p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink">
        {page.businessName}
      </h1>
      {place ? (
        <p className="mt-1 text-sm text-brand-muted">{place}</p>
      ) : null}

      <div className="mt-6 flex flex-col gap-3">
        {page.phone ? (
          <a
            href={`tel:${page.phone}`}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-card text-sm font-semibold text-ink transition active:scale-[0.98]"
          >
            <PhoneIcon className="size-4" />
            Call
          </a>
        ) : null}
        {page.whatsappUrl ? (
          <a
            href={enquiryWhatsAppClickPath(page.token)}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand text-sm font-semibold text-lime transition active:scale-[0.98]"
          >
            WhatsApp
          </a>
        ) : null}
      </div>

      <Suspense
        fallback={
          <div className="mt-6 h-72 animate-pulse rounded-3xl border border-line bg-card" />
        }
      >
        <EnquiryForm
          token={page.token}
          businessName={page.businessName}
          services={page.services}
          error={error}
        />
      </Suspense>
    </main>
  );
}
