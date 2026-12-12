import Link from "next/link";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { VerifyFirstNote } from "@/components/business/verify-first-note";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { inputClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { prisma } from "@/lib/prisma";
import {
  proposeAttributeChangeAction,
  suggestAttributesAction,
} from "@/server/actions/attribute-actions";
import {
  parseSuggestionParam,
  profileEvidenceText,
  vetSuggestions,
  type AttributeSuggestion,
} from "@/server/actions/attribute-suggest";
import { storedFromGoogle } from "@/server/actions/attribute-change";
import {
  ATTRIBUTE_ANSWER_FIELD,
  ATTRIBUTE_TYPE_FIELD,
  attributeFitsControl,
  effectiveAttributes,
} from "@/server/actions/attribute-form";
import {
  displayAttributeValue,
  serializeAttributeValue,
} from "@/server/actions/attribute-payload";
import { loadPendingAttributes } from "@/server/actions/attribute-proposal";
import { recommendationKey } from "@/server/actions/gbp-diff";
import { resolveGbpRead } from "@/server/actions/gbp-target";
import { getWorkspace } from "@/server/business/access";
import { GbpError } from "@/server/channels/gbp/errors";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { GbpAttributeMeta, GbpAttributeValue } from "@/server/channels/gbp/types";

type Props = {
  error: string | undefined;
  /** The `?ai=` link value: AI suggestions to fill in. Never trusted; re-checked here. */
  ai: string | undefined;
};

const quietButton =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60";
const primaryButton =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 text-sm font-semibold text-card transition active:scale-[0.98] disabled:opacity-60";

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-card p-5 sm:p-8">
      <h2 className="font-display text-lg font-semibold text-ink">
        Attributes on Google
      </h2>
      <p className="mt-1 text-sm text-brand-muted">
        Details customers filter by, such as accessibility, payments and
        amenities. Only the ones you change are sent, and only after you approve
        them.
      </p>
      <div className="mt-5 flex flex-col gap-4">{children}</div>
    </section>
  );
}

/**
 * What a control starts from: what Google shows (with any waiting change), or, for an
 * attribute that is not set yet, the AI's checked suggestion. A suggestion never
 * overrides a value that is already there (those are not candidates).
 */
function filledIn(
  have: GbpAttributeValue | undefined,
  suggestion: AttributeSuggestion | undefined
): GbpAttributeValue | undefined {
  if (have || !suggestion) return have;
  return {
    id: suggestion.id,
    valueType: suggestion.valueType,
    bool: suggestion.valueType === "BOOL" ? true : null,
    choices: suggestion.valueType === "BOOL" ? [] : suggestion.choices,
    unsetChoices: [],
    uris: [],
  };
}

/** One attribute as the right control for its kind, starting from `have`. */
function AttributeControl({
  meta,
  have,
  disabled,
  suggestion,
}: {
  meta: GbpAttributeMeta;
  /** What the control starts from: Google plus any waiting change, or the AI's suggestion. */
  have: GbpAttributeValue | undefined;
  disabled: boolean;
  suggestion?: AttributeSuggestion;
}) {
  const why = suggestion ? (
    <p className="rounded-lg bg-lime/40 px-3 py-2 text-xs text-ink">
      Suggested by AI: {suggestion.choiceLabels.join(", ")}. Your text says
      &ldquo;{suggestion.evidence}&rdquo;. Check it, or set it back to Not set.
    </p>
  ) : null;
  if (!attributeFitsControl(have, meta)) {
    // The control would lose part of this value (an old choice, several links, ...):
    // show it as it is and post nothing for it, so it can never be altered by accident.
    const shown = have
      ? displayAttributeValue(
          serializeAttributeValue({ set: [storedFromGoogle(have, meta)], unset: [] })
        )
      : null;
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-ink">{meta.displayName}</p>
        <p className="whitespace-pre-line text-sm text-brand-muted">
          {shown ?? "Set on Google in a way this card cannot edit."} Change it on Google
          directly.
        </p>
      </div>
    );
  }
  const name = `${ATTRIBUTE_ANSWER_FIELD}${meta.id}`;
  const labelId = `attr-${meta.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const typeField = (
    <input type="hidden" name={`${ATTRIBUTE_TYPE_FIELD}${meta.id}`} value={meta.valueType} />
  );

  if (meta.valueType === "REPEATED_ENUM") {
    const on = new Set(have?.choices ?? []);
    return (
      <fieldset className="flex flex-col gap-1" disabled={disabled}>
        {typeField}
        <legend className="text-sm font-medium text-ink">{meta.displayName}</legend>
        {why}
        {meta.options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 items-center gap-3 text-sm text-ink"
          >
            <input
              type="checkbox"
              name={name}
              value={option.value}
              defaultChecked={on.has(option.value)}
              className="size-5"
            />
            {option.displayName}
          </label>
        ))}
      </fieldset>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {typeField}
      <label htmlFor={labelId} className="text-sm font-medium text-ink">
        {meta.displayName}
      </label>
      {why}
      {meta.valueType === "URL" ? (
        <input
          id={labelId}
          name={name}
          type="url"
          inputMode="url"
          maxLength={2000}
          placeholder="https://"
          defaultValue={have?.uris[0] ?? ""}
          disabled={disabled}
          className={inputClass}
        />
      ) : meta.valueType === "BOOL" ? (
        <select
          id={labelId}
          name={name}
          defaultValue={have?.bool === true ? "yes" : have?.bool === false ? "no" : ""}
          disabled={disabled}
          className={inputClass}
        >
          <option value="">Not set</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      ) : (
        <select
          id={labelId}
          name={name}
          defaultValue={have?.choices[0] ?? ""}
          disabled={disabled}
          className={inputClass}
        >
          <option value="">Not set</option>
          {meta.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.displayName}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/** Loads the live attributes, so it sits behind Suspense and never blocks the profile form. */
async function AttributesBody({ error, ai }: Props) {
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
        <VerifyFirstNote what="you can set your attributes here" />
      </CardShell>
    );
  }

  const caps = provider.capabilities();
  if (caps.attributes !== "supported") {
    return (
      <CardShell>
        <p className="text-sm text-brand-muted">
          This Google connection cannot read attributes yet.
        </p>
      </CardShell>
    );
  }

  const ready = await resolveGbpRead(workspace.organizationId, externalRef);
  if ("unavailable" in ready) return null;

  let metas: readonly GbpAttributeMeta[] = [];
  let current: readonly GbpAttributeValue[] = [];
  let readProblem: string | null = null;
  try {
    [metas, current] = await Promise.all([
      provider.listAttributeMetadata(
        { organizationId: workspace.organizationId },
        ready.resourceName
      ),
      provider.getAttributes({ organizationId: workspace.organizationId }, ready.resourceName),
    ]);
  } catch (cause) {
    if (!(cause instanceof GbpError)) throw cause;
    readProblem = "Could not reach Google right now. Try again in a moment.";
  }

  if (readProblem) {
    return (
      <CardShell>
        <p className="text-sm text-brand-muted">{readProblem}</p>
      </CardShell>
    );
  }

  const canWrite = caps.writeProfile === "supported";
  const [waiting, pendingValue] = await Promise.all([
    prisma.action.findFirst({
      where: {
        businessId: business.id,
        status: "AWAITING_APPROVAL",
        recommendation: { key: recommendationKey("attributes") },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    }),
    loadPendingAttributes(business.id),
  ]);
  const effective = effectiveAttributes(current, pendingValue);

  // AI suggestions arrive in the link, so they are re-checked here against the fresh list, what
  // is already set, and the owner's current text: a crafted link can fill in nothing.
  const suggestions = new Map(
    vetSuggestions(parseSuggestionParam(ai), {
      metas,
      effective,
      profileText: profileEvidenceText(business),
    }).map((s) => [s.id, s])
  );

  // Deprecated attributes are never offered: Google ignores changes to them.
  const groups = new Map<string, GbpAttributeMeta[]>();
  for (const meta of metas) {
    if (meta.deprecated) continue;
    const key = meta.groupDisplayName ?? "Other";
    groups.set(key, [...(groups.get(key) ?? []), meta]);
  }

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
      {waiting ? (
        <p className="rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          An attributes change is waiting for you.{" "}
          <Link href={`/actions/${waiting.id}`} className="underline">
            Review it
          </Link>
          . Anything you save now is added to it.
        </p>
      ) : pendingValue ? (
        <p className="rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          An attributes change is on its way to Google. This card shows it, so
          the values may differ from Google until it lands.
        </p>
      ) : null}

      {suggestions.size > 0 ? (
        <p role="status" className="rounded-xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          AI filled in {suggestions.size} {suggestions.size === 1 ? "attribute" : "attributes"} below,
          each with the words from your profile it is based on. Nothing is saved yet: check
          them, then press Review changes.
        </p>
      ) : null}

      {ai && suggestions.size === 0 ? (
        <p className="rounded-xl bg-card px-4 py-3 text-sm text-brand-muted ring-1 ring-line">
          Those suggestions no longer apply (already set, or your profile text changed). Press
          Suggest with AI to try again.
        </p>
      ) : null}

      {groups.size > 0 && canWrite ? (
        <form action={suggestAttributesAction}>
          <SubmitButton pendingLabel="Reading your profile…" className={quietButton}>
            Suggest with AI
          </SubmitButton>
          <p className="mt-2 text-xs text-brand-muted">
            Looks only at your own description and services. It never guesses, never
            answers No, and never touches &ldquo;identifies as&rdquo; attributes.
          </p>
        </form>
      ) : null}

      {groups.size === 0 ? (
        <p className="text-sm text-brand-muted">
          Google lists no attributes for your business category.
        </p>
      ) : (
        <form action={proposeAttributeChangeAction} className="flex flex-col gap-3">
          {[...groups].map(([group, items]) => (
            <details
              key={group}
              open={items.some((m) => suggestions.has(m.id)) || undefined}
              className="rounded-2xl border border-line px-4 py-1 open:pb-4"
            >
              <summary className="flex min-h-12 cursor-pointer items-center justify-between text-sm font-semibold text-ink">
                {group}
                <span className="text-xs font-normal text-brand-muted">
                  {items.filter((m) => effective.has(m.id)).length} of {items.length} set
                </span>
              </summary>
              <div className="mt-2 flex flex-col gap-4">
                {items.map((meta) => (
                  <AttributeControl
                    key={meta.id}
                    meta={meta}
                    have={filledIn(effective.get(meta.id), suggestions.get(meta.id))}
                    disabled={!canWrite}
                    suggestion={suggestions.get(meta.id)}
                  />
                ))}
              </div>
            </details>
          ))}
          {canWrite ? (
            <SubmitButton pendingLabel="Preparing…" className={primaryButton}>
              Review changes
            </SubmitButton>
          ) : (
            <p className="text-xs text-brand-muted">
              This is a test connection: you can look, but it cannot send
              attribute changes to Google.
            </p>
          )}
        </form>
      )}
    </CardShell>
  );
}

export function GoogleAttributesCard(props: Props) {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <AttributesBody {...props} />
    </Suspense>
  );
}
