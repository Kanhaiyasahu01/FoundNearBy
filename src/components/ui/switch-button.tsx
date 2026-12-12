"use client";

import { useFormStatus } from "react-dom";
import { cn } from "@/lib/utils";

/** An on/off switch that submits its form. It moves at once, while the server saves. */
export function SwitchButton({ on, label, disabled }: { on: boolean; label: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  const shown = pending ? !on : on;
  return (
    <button
      type="submit"
      role="switch"
      aria-checked={shown}
      aria-label={label}
      disabled={disabled || pending}
      className="flex min-h-11 shrink-0 items-center disabled:cursor-default disabled:opacity-60"
    >
      <span className={cn("flex h-7 w-12 rounded-full border p-0.5 transition", shown ? "border-lime bg-lime" : "border-line bg-paper-deep")}>
        <span className={cn("size-[1.375rem] rounded-full transition", shown ? "translate-x-5 bg-brand" : "bg-brand-muted")} />
      </span>
    </button>
  );
}
