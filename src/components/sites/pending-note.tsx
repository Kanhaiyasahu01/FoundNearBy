"use client";

import { Loader2Icon } from "lucide-react";
import { useFormStatus } from "react-dom";

/** Shown inside a form while it is working, so a tap on a template is visibly doing something. */
export function PendingNote({ label }: { label: string }) {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return (
    <p role="status" className="flex items-center gap-2 text-sm font-semibold text-accent-ink">
      <Loader2Icon className="size-4 animate-spin" aria-hidden /> {label}
    </p>
  );
}
