"use client";

import { useState } from "react";

type ReviewRequestCopyProps = {
  url: string;
};

/**
 * Copy-to-clipboard leaf for the review-request short URL (thumb-zone button).
 */
export function ReviewRequestCopy({ url }: ReviewRequestCopyProps) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className="inline-flex h-12 w-full items-center justify-center rounded-full bg-brand px-7 text-sm font-semibold text-lime transition active:scale-[0.98]"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}
