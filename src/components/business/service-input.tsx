"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

type ServiceInputProps = {
  defaultServices?: readonly string[];
  suggestions?: readonly string[];
};

/** Split pasted/typed text on commas and newlines into clean service names. */
function splitServices(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Chip input for services. Submits via repeated hidden `services` fields so
 * the surrounding form stays a plain server-action form.
 *
 * Whatever is still typed in the box at submit time is also sent — an owner
 * who types "Haircut" and taps Continue must not lose it or get a confusing
 * "required" error just because they skipped pressing Enter.
 */
export function ServiceInput({
  defaultServices = [],
  suggestions = [],
}: ServiceInputProps) {
  const [items, setItems] = useState<string[]>([...defaultServices]);
  const [draft, setDraft] = useState("");

  const pending = splitServices(draft);
  const isSelected = (name: string) =>
    items.some((item) => item.toLowerCase() === name.toLowerCase());

  function addServices(names: string[]) {
    setItems((current) => {
      const next = [...current];
      for (const name of names) {
        if (!next.some((item) => item.toLowerCase() === name.toLowerCase())) {
          next.push(name);
        }
      }
      return next;
    });
  }

  function commitDraft() {
    if (pending.length === 0) return;
    addServices(pending);
    setDraft("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter must add a chip, not submit the whole form.
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      commitDraft();
    }
    if (event.key === "Backspace" && draft === "" && items.length > 0) {
      setItems((current) => current.slice(0, -1));
    }
  }

  const unusedSuggestions = suggestions.filter((name) => !isSelected(name));

  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => (
        <input key={item} type="hidden" name="services" value={item} />
      ))}
      {pending.map((item) => (
        <input key={`draft-${item}`} type="hidden" name="services" value={item} />
      ))}

      <div className="flex gap-2">
        <input
          id="service-draft"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a service and press Enter"
          autoComplete="off"
          // Native validity: satisfied by a chip OR text still in the box.
          required={items.length === 0}
          className="h-12 w-full rounded-xl border border-line bg-card px-4 text-base text-ink outline-none transition placeholder:text-brand-muted/70 focus:border-ink focus:ring-2 focus:ring-lime"
        />
        <button
          type="button"
          onClick={commitDraft}
          disabled={pending.length === 0}
          aria-label="Add service"
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-lime text-accent-ink transition hover:bg-lime/80 disabled:opacity-40"
        >
          <PlusIcon className="size-5" />
        </button>
      </div>

      {items.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Your services">
          {items.map((item) => (
            <li
              key={item}
              className="inline-flex items-center gap-1.5 rounded-full bg-brand py-1.5 pr-1.5 pl-3.5 text-sm font-medium text-lime"
            >
              {item}
              <button
                type="button"
                aria-label={`Remove ${item}`}
                onClick={() =>
                  setItems((current) => current.filter((entry) => entry !== item))
                }
                className="inline-flex size-5 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/30"
              >
                <XIcon className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {unusedSuggestions.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-brand-muted">
            Tap to add common services
          </p>
          <div className="flex flex-wrap gap-2">
            {unusedSuggestions.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => addServices([name])}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-3 py-1.5 text-sm font-medium text-ink transition hover:border-ink hover:bg-lime/40"
              >
                <PlusIcon className="size-3.5" />
                {name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
