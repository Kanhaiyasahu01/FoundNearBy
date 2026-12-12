"use client";

import { SparklesIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { writeEnquiryReplyWithAiAction } from "@/server/gbp-agent/owner-text-actions";

type Props = {
  leadId: string;
  /** The customer's number as digits only (for wa.me), or null when it is not a usable number. */
  waDigits: string | null;
};

/**
 * "Write with AI" on one enquiry: drafts a short WhatsApp reply into a box the owner reads and edits, then sends
 * from WhatsApp themselves. Nothing is sent by FoundNearBy. The link host is fixed to wa.me and the text is encoded.
 */
export function LeadAiReply({ leadId, waDigits }: Props) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function write() {
    setMessage(null);
    startTransition(async () => {
      const result = await writeEnquiryReplyWithAiAction(leadId);
      if (result.ok) {
        setText(result.text);
        setOpen(true);
      } else {
        setMessage(result.error);
      }
    });
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={write}
        disabled={pending}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold text-ink transition active:bg-paper-deep disabled:opacity-60"
      >
        <SparklesIcon className="size-4" aria-hidden />
        {pending ? "Writing…" : "Write a reply with AI"}
      </button>
      {message ? (
        <p role="alert" className="mt-2 text-xs font-medium text-red-700 dark:text-red-300">
          {message}
        </p>
      ) : null}
      {open ? (
        <div className="mt-2 flex flex-col gap-2">
          <label htmlFor={`reply-${leadId}`} className="sr-only">
            Reply to send
          </label>
          <textarea
            id={`reply-${leadId}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={600}
            className="w-full rounded-xl border border-line bg-card px-3 py-2 text-base text-ink"
          />
          {waDigits && text.trim() ? (
            <a
              href={`https://wa.me/${waDigits}?text=${encodeURIComponent(text.trim())}`}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 text-sm font-semibold text-paper transition active:scale-[0.98]"
            >
              Open in WhatsApp
            </a>
          ) : null}
          <p className="text-xs text-brand-muted">Written by AI. Read it and change anything before you send.</p>
        </div>
      ) : null}
    </div>
  );
}
