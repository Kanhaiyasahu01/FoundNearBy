"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangleIcon, CheckCircle2Icon, Loader2Icon } from "lucide-react";
import type { DraftProgress } from "@/server/posts/draft-status-model";

type DraftStatusProps = {
  /** Server-rendered state; the stream takes over from here. */
  initial: DraftProgress;
  /** The request being tracked (a uuid the server issued). */
  batch: string;
  /** Where "done" sends the owner to review the drafts. */
  reviewHref: string;
};

/** Narrow an SSE payload to the fields the card reads; ignore anything else. */
function parseProgress(raw: string): DraftProgress | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const v = value as Record<string, unknown>;
    if (
      typeof v.phase === "string" &&
      typeof v.title === "string" &&
      typeof v.detail === "string" &&
      typeof v.active === "boolean"
    ) {
      return v as unknown as DraftProgress;
    }
  } catch {
    // A malformed frame is ignored; the next one (or a reload) corrects it.
  }
  return null;
}

/**
 * Status card for an AI drafting request. While it is in flight it listens to
 * the server's SSE feed (`/api/posts/draft-status`) so Queued -> Writing -> Ready
 * updates without re-rendering the page; when it finishes it refreshes the page
 * once so the new drafts and calendar appear. `aria-live` announces changes.
 */
export function DraftStatus({ initial, batch, reviewHref }: DraftStatusProps) {
  const router = useRouter();
  const [progress, setProgress] = useState(initial);

  // A new server render (a reload or refresh) is the fresher truth: adopt it
  // during render rather than in an effect, so there is no stale frame.
  const [seenInitial, setSeenInitial] = useState(initial);
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    setProgress(initial);
  }

  useEffect(() => {
    if (!initial.active) return;
    const source = new EventSource(
      `/api/posts/draft-status?batch=${encodeURIComponent(batch)}`
    );

    source.addEventListener("progress", (event) => {
      const next = parseProgress((event as MessageEvent<string>).data);
      if (next) setProgress(next);
    });
    source.addEventListener("done", (event) => {
      const next = parseProgress((event as MessageEvent<string>).data);
      if (next) setProgress(next);
      // The stream is finished: stop the browser's auto-reconnect, then load
      // the drafts once.
      source.close();
      router.refresh();
    });
    source.addEventListener("timeout", () => {
      source.close();
      setProgress((current) => ({
        ...current,
        active: false,
        detail: "Taking longer than usual. Reload this page to check again.",
      }));
    });
    source.addEventListener("error", () => {
      // EventSource retries by itself on a dropped connection. Only a closed
      // source (server said no, for example 401) is final: fall back to a page
      // reload, which renders the real state.
      if (source.readyState === EventSource.CLOSED) router.refresh();
    });

    return () => source.close();
  }, [batch, initial.active, router]);

  const failed = progress.phase === "failed" || progress.phase === "missing";
  const done = progress.phase === "done";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mt-5 flex items-start gap-3 rounded-2xl border px-4 py-3.5 ${
        failed
          ? "border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40"
          : done
            ? "border-lime/60 bg-lime/30"
            : "border-line bg-card"
      }`}
    >
      <span className="mt-0.5 shrink-0">
        {failed ? (
          <AlertTriangleIcon className="size-5 text-red-700 dark:text-red-300" />
        ) : done ? (
          <CheckCircle2Icon className="size-5 text-accent-ink" />
        ) : (
          <Loader2Icon className="size-5 text-ink motion-safe:animate-spin" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`text-sm font-semibold ${failed ? "text-red-800" : "text-ink"}`}
        >
          {progress.title}
        </p>
        <p
          className={`mt-0.5 text-sm ${failed ? "text-red-700 dark:text-red-300" : "text-brand-muted"}`}
        >
          {progress.detail}
        </p>
        {done ? (
          <Link
            href={reviewHref}
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline"
          >
            Review drafts
          </Link>
        ) : null}
      </div>
    </div>
  );
}
