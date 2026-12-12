import Link from "next/link";
import { ContentSkeleton } from "@/components/app/app-shell";
import { Suspense } from "react";
import { CategorySearch } from "@/components/business/category-search";
import { VerifyFirstNote } from "@/components/business/verify-first-note";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { SubmitButton } from "@/components/ui/submit-button";
import { prisma } from "@/lib/prisma";
import { resolveGbpRead } from "@/server/actions/gbp-target";
import { proposeCategoryChangeAction } from "@/server/actions/category-actions";
import { getWorkspace } from "@/server/business/access";
import { GbpError } from "@/server/channels/gbp/errors";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { GbpCategorySet } from "@/server/channels/gbp/types";

type Props = {
  error: string | undefined;
};

const smallButton =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60";

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-card p-5 sm:p-8">
      <h2 className="font-display text-lg font-semibold text-ink">
        Categories on Google
      </h2>
      <p className="mt-1 text-sm text-brand-muted">
        Your main category decides where you show up. Extra categories help you
        appear for related searches. Changes go to you for approval first.
      </p>
      <div className="mt-5 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/** Loads the live listing, so it sits behind Suspense and never blocks the profile form. */
async function CategoriesBody({ error }: Props) {
  const workspace = await getWorkspace();
  const business = workspace?.business ?? null;
  const externalRef = business?.location?.channels.find(
    (c) => c.channel === "GOOGLE_BUSINESS_PROFILE" && c.status === "CONNECTED"
  )?.externalId;
  const provider = getGbpProvider();
  if (!workspace || !business || !externalRef || !provider) return null;

  // An unverified listing: no Google call is made until it is verified.
  if (!(await googleAccess(business.id)).allowed) {
    return (
      <CardShell>
        <VerifyFirstNote what="you can manage your categories here" />
      </CardShell>
    );
  }

  const caps = provider.capabilities();
  if (caps.categories !== "supported") {
    return (
      <CardShell>
        <p className="text-sm text-brand-muted">
          This Google connection cannot read categories yet.
        </p>
      </CardShell>
    );
  }

  const ready = await resolveGbpRead(workspace.organizationId, externalRef);
  if ("unavailable" in ready) return null;

  let categories: GbpCategorySet | null = null;
  let readProblem: string | null = null;
  try {
    const locations = await provider.listLocations({
      organizationId: workspace.organizationId,
    });
    categories =
      locations.find((l) => l.resourceName === ready.resourceName)?.categories ??
      null;
  } catch (cause) {
    if (!(cause instanceof GbpError)) throw cause;
    readProblem = "Could not reach Google right now. Try again in a moment.";
  }

  if (!categories) {
    return (
      <CardShell>
        <p className="text-sm text-brand-muted">
          {readProblem ?? "We could not read your categories right now."}
        </p>
      </CardShell>
    );
  }

  const canWrite = caps.writeProfile === "supported";
  const pending = await prisma.action.findFirst({
    where: {
      businessId: business.id,
      status: "AWAITING_APPROVAL",
      payload: { path: ["field"], equals: "categories" },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  const have = new Set([
    ...(categories.primary ? [categories.primary.id] : []),
    ...categories.additional.map((c) => c.id),
  ]);

  return (
    <CardShell>
      {error ? (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}
      {pending ? (
        <p className="rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          A category change is waiting for you.{" "}
          <Link href={`/actions/${pending.id}`} className="underline">
            Review it
          </Link>
        </p>
      ) : null}

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-muted">
          Main category
        </p>
        <p className="mt-1 text-base font-semibold text-ink">
          {categories.primary?.displayName ?? "None set on Google"}
        </p>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-muted">
          Extra categories ({categories.additional.length} of 9)
        </p>
        {categories.additional.length === 0 ? (
          <p className="mt-1 text-sm text-brand-muted">None yet.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {categories.additional.map((category) => (
              <li
                key={category.id}
                className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-line px-4 py-2"
              >
                <span className="text-sm font-medium text-ink">
                  {category.displayName}
                </span>
                {canWrite ? (
                  <form action={proposeCategoryChangeAction}>
                    <input type="hidden" name="kind" value="remove" />
                    <input type="hidden" name="id" value={category.id} />
                    <SubmitButton pendingLabel="…" className={smallButton}>
                      Remove
                    </SubmitButton>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <CategorySearch have={[...have]} canWrite={canWrite} />

      {!canWrite ? (
        <p className="text-xs text-brand-muted">
          This is a test connection: you can look, but it cannot send category
          changes to Google.
        </p>
      ) : null}
    </CardShell>
  );
}

export function GoogleCategoriesCard(props: Props) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <CategoriesBody {...props} />
    </Suspense>
  );
}
