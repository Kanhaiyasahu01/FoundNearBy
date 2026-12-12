import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TemplateAiButton } from "@/components/account/template-ai-button";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { isLlmConfigured } from "@/server/llm/config";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import {
  createReplyTemplateAction,
  deleteReplyTemplateAction,
} from "@/server/reputation/template-actions";
import { listReplyTemplates } from "@/server/reputation/templates";
import { REVIEW_REPLY_MAX } from "@/server/reputation/payload";

type TemplatesViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Owner CRUD for saved review-reply snippets. Inserted from Actions detail.
 */
export async function TemplatesView({ searchParams }: TemplatesViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const params = await searchParams;
  const rawError = params.error;
  const error = (Array.isArray(rawError) ? rawError[0] : rawError)?.slice(0, 200);
  const saved = params.saved === "1";
  const templates = await listReplyTemplates(workspace.business.id);

  return (
    <div className="mx-auto w-full max-w-xl">
      <Link
        href="/account"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-muted active:text-ink"
      >
        <ArrowLeftIcon className="size-4" />
        Account
      </Link>
      <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink">
        Reply templates
      </h1>
      <p className="mt-1 text-sm text-brand-muted">
        Save short replies and insert them when approving a review.
      </p>

      {saved ? (
        <p
          role="status"
          className="mt-4 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          Template saved.
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      <form
        action={createReplyTemplateAction}
        className="mt-5 flex flex-col gap-3 rounded-3xl border border-line bg-card p-5"
      >
        <Field label="Title" htmlFor="title" hint="Shown in the picker on Actions.">
          <input
            id="title"
            name="title"
            required
            maxLength={80}
            placeholder="Thank you"
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <Field label="Reply body" htmlFor="body">
          <textarea
            id="body"
            name="body"
            required
            rows={4}
            maxLength={REVIEW_REPLY_MAX}
            placeholder="Thanks for the kind words — we look forward to seeing you again."
            className={`${inputClass} h-auto py-3`}
          />
        </Field>
        {isLlmConfigured() ? <TemplateAiButton /> : null}
        <SubmitButton pendingLabel="Saving…" className={primaryButtonClass}>
          Save template
        </SubmitButton>
      </form>

      <section className="mt-6">
        <h2 className="font-display text-lg font-semibold text-ink">
          Saved ({templates.length})
        </h2>
        {templates.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
            No templates yet. Add one above.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {templates.map((t) => (
              <li
                key={t.id}
                className="rounded-2xl border border-line bg-card px-4 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink">{t.title}</p>
                    <p className="mt-1 text-xs whitespace-pre-wrap text-brand-muted">
                      {t.body}
                    </p>
                  </div>
                  <form action={deleteReplyTemplateAction}>
                    <input type="hidden" name="templateId" value={t.id} />
                    <SubmitButton
                      pendingLabel="…"
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-line text-brand-muted active:bg-red-50 dark:active:bg-red-950/50 active:text-red-700 dark:active:text-red-300"
                      aria-label={`Delete ${t.title}`}
                    >
                      <Trash2Icon className="size-4" />
                    </SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
