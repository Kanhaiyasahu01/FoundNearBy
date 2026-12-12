"use client";

import { SparklesIcon } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { writeTemplateWithAiAction } from "@/server/gbp-agent/owner-text-actions";

/**
 * "Write with AI" for the reply template form: reads the Title box, fills the Reply body box, and leaves the
 * owner to edit and save. It is a plain button inside the form (never a second form) and saves nothing itself.
 */
export function TemplateAiButton() {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function write() {
    const form = buttonRef.current?.form;
    const title = (form?.elements.namedItem("title") as HTMLInputElement | null)?.value ?? "";
    const body = form?.elements.namedItem("body") as HTMLTextAreaElement | null;
    setMessage(null);
    startTransition(async () => {
      const result = await writeTemplateWithAiAction(title);
      if (result.ok && body) {
        body.value = result.text;
        body.focus();
        setMessage("Written for you. Read it, change anything, then save.");
      } else if (!result.ok) {
        setMessage(result.error);
      }
    });
  }

  return (
    <div>
      <button
        ref={buttonRef}
        type="button"
        onClick={write}
        disabled={pending}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60"
      >
        <SparklesIcon className="size-4" aria-hidden />
        {pending ? "Writing…" : "Write with AI"}
      </button>
      {message ? (
        <p role="status" className="mt-2 text-xs font-medium text-brand-muted">
          {message}
        </p>
      ) : null}
    </div>
  );
}
