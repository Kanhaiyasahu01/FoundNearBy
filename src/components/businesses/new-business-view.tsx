import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { PageIntro } from "@/components/app/page-intro";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { createBusinessAction } from "@/server/business/actions";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";

type NewBusinessViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Quick-add another business under the current org (mobile-first form).
 */
export async function NewBusinessView({ searchParams }: NewBusinessViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace) redirect("/onboarding");

  const params = await searchParams;
  const raw = params.error;
  const error = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 200);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link
        href="/businesses"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-muted active:text-ink"
      >
        <ArrowLeftIcon className="size-4" />
        Businesses
      </Link>
      <PageIntro
        eyebrow="Add business"
        title="New location"
        description="Name, category, city, phone, and one service — enough to enter the product. You can enrich the profile next."
      />

      {error ? (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      <form action={createBusinessAction} className="mt-6 flex flex-col gap-4">
        <Field label="Business name" htmlFor="name">
          <input
            id="name"
            name="name"
            required
            autoComplete="organization"
            className={inputClass}
          />
        </Field>
        <Field label="Category" htmlFor="category" hint="e.g. Hair salon">
          <input id="category" name="category" required className={inputClass} />
        </Field>
        <Field label="City" htmlFor="city">
          <input id="city" name="city" required className={inputClass} />
        </Field>
        <Field label="Phone" htmlFor="phone">
          <input
            id="phone"
            name="phone"
            required
            inputMode="tel"
            autoComplete="tel"
            className={inputClass}
          />
        </Field>
        <Field label="Primary service" htmlFor="service">
          <input id="service" name="service" required className={inputClass} />
        </Field>
        <SubmitButton pendingLabel="Creating…" className={primaryButtonClass}>
          Create and switch
        </SubmitButton>
      </form>
    </div>
  );
}
