"use client";

import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { useEffect } from "react";
import { logUnexpectedFailure } from "@/lib/safe-log";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  display: "swap",
});

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  display: "swap",
});

/**
 * Replaces the root layout when it itself throws. Must render `<html>` and
 * `<body>`; keeps branding fonts so the recovery screen still feels like the app.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    logUnexpectedFailure("global.error", error);
  }, [error]);

  return (
    <html
      lang="en"
      className={`${figtree.variable} ${bricolage.variable} h-full`}
    >
      <body className="flex min-h-full flex-col bg-paper text-ink">
        <div
          role="alert"
          className="mx-auto flex min-h-full w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-16 text-center"
        >
          <h1 className="font-display text-2xl font-semibold">
            FoundNearBy hit a serious error
          </h1>
          <p className="mt-2 text-base text-brand-muted">
            Please try again. If this keeps happening, sign out and back in.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="mt-8 inline-flex h-12 min-h-11 items-center justify-center rounded-full bg-brand px-7 text-sm font-semibold text-lime"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
