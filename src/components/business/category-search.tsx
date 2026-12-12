"use client";

import { useEffect, useRef, useState } from "react";
import { inputClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  proposeCategoryChangeAction,
  searchCategoriesAction,
  type CategorySearchResult,
} from "@/server/actions/category-actions";

/** Wait this long after the last keystroke before asking Google. */
export const CATEGORY_SEARCH_DEBOUNCE_MS = 350;

type Props = {
  /** Ids already on the listing, so they show as "Already on your listing". */
  have: readonly string[];
  /** False on a test connection: results are shown but cannot be added. */
  canWrite: boolean;
};

type Answer = { query: string; outcome: CategorySearchResult };

const smallButton =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60";

/**
 * Search-as-you-type for Google categories. The browser waits for a pause in
 * typing (debounce), asks the server (which limits and validates), and ignores
 * any answer that is no longer for what is in the box, so a slow reply can
 * never overwrite a newer one. Always says what happened: a hint, "searching",
 * the matches, "no matches", or an error.
 */
export function CategorySearch({ have, canWrite }: Props) {
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const latest = useRef("");

  const query = text.trim().replace(/\s+/g, " ");
  const searchable = query.length >= 2;

  useEffect(() => {
    latest.current = query;
    if (query.length < 2) return;
    const timer = setTimeout(async () => {
      let outcome: CategorySearchResult;
      try {
        outcome = await searchCategoriesAction(query);
      } catch {
        outcome = { ok: false, error: "Something went wrong. Try again." };
      }
      // Only the answer for what is typed NOW may be shown.
      if (latest.current === query) setAnswer({ query, outcome });
    }, CATEGORY_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const current = searchable && answer?.query === query ? answer.outcome : null;
  const owned = new Set(have);

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={60}
        autoComplete="off"
        enterKeyHint="search"
        placeholder="Search categories, e.g. salon"
        aria-label="Search Google categories"
        className={inputClass}
      />
      <div role="status" aria-live="polite" className="text-sm text-brand-muted">
        {!searchable ? (
          <p>Type at least two letters to see matching categories.</p>
        ) : current === null ? (
          <p>Searching…</p>
        ) : !current.ok ? (
          <p>{current.error}</p>
        ) : current.results.length === 0 ? (
          <p>
            No categories match “{query}”. Try a shorter or different word.
          </p>
        ) : null}
      </div>

      {current?.ok && current.results.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {current.results.map((category) => (
            <li
              key={category.id}
              className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-line px-4 py-2"
            >
              <span className="text-sm text-ink">{category.name}</span>
              {owned.has(category.id) ? (
                <span className="text-xs font-medium text-brand-muted">
                  Already on your Google profile
                </span>
              ) : canWrite ? (
                <form action={proposeCategoryChangeAction}>
                  <input type="hidden" name="kind" value="add" />
                  <input type="hidden" name="id" value={category.id} />
                  <input type="hidden" name="name" value={category.name} />
                  <SubmitButton pendingLabel="…" className={smallButton}>
                    Add
                  </SubmitButton>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
