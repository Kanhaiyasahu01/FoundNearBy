"use client";

import { SparklesIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { HoursEditor } from "@/components/business/hours-editor";
import { readHoursFromWordsAction } from "@/server/gbp-agent/hours-actions";
import type { GbpRegularHours } from "@/server/channels/gbp/types";

type Props = {
  defaultHours: GbpRegularHours | null;
  /** Show the "Write with AI" box (the AI is configured). */
  aiOn: boolean;
};

/**
 * The weekly hours grid with a "Write with AI" box above it: the owner types their hours in words, the AI fills
 * the grid, and the owner checks and changes it before sending. The AI only restates what was typed; nothing is
 * saved or sent from this box. It sits inside the hours form, so it is a plain button, never a second form.
 */
export function HoursEditorWithAi({ defaultHours, aiOn }: Props) {
  const [hours, setHours] = useState(defaultHours);
  // Remount the grid when the AI fills it, because the grid keeps its own state from its first render.
  const [version, setVersion] = useState(0);
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function fill() {
    setMessage(null);
    startTransition(async () => {
      const result = await readHoursFromWordsAction(text);
      if (result.ok) {
        setHours(result.hours);
        setVersion((v) => v + 1);
        setMessage({ tone: "ok", text: "Filled in below. Check each day, then review and send." });
      } else {
        setMessage({ tone: "error", text: result.error });
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {aiOn ? (
        <div className="rounded-2xl bg-paper-deep px-3 py-3">
          <label htmlFor="hours-words" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <SparklesIcon className="size-4" aria-hidden />
            Write with AI
          </label>
          <p className="mt-0.5 text-xs text-brand-muted">
            Type your hours in your own words. AI only reads what you wrote and fills the days below; it never guesses.
          </p>
          <textarea
            id="hours-words"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            maxLength={400}
            placeholder="Mon to Sat 9am to 9pm, Sunday closed"
            className="mt-2 w-full rounded-xl border border-line bg-card px-3 py-2 text-base text-ink"
          />
          <button
            type="button"
            onClick={fill}
            disabled={pending || text.trim().length === 0}
            className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60"
          >
            {pending ? "Reading…" : "Fill the days for me"}
          </button>
          {message ? (
            <p
              role={message.tone === "error" ? "alert" : "status"}
              className={`mt-2 text-xs font-medium ${message.tone === "error" ? "text-red-700 dark:text-red-300" : "text-accent-ink"}`}
            >
              {message.text}
            </p>
          ) : null}
        </div>
      ) : null}
      <HoursEditor key={version} defaultHours={hours} />
    </div>
  );
}
