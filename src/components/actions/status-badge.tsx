import { cn } from "@/lib/utils";
import type { ActionStatus } from "@/generated/prisma/enums";
import { ACTION_STATUS_LABEL } from "@/server/actions/status";

const TONE: Record<ActionStatus, string> = {
  AWAITING_APPROVAL: "bg-amber-100 text-amber-900",
  APPROVED: "bg-sky-100 text-sky-900",
  RUNNING: "bg-sky-100 text-sky-900",
  SUBMITTED: "bg-sky-100 text-sky-900",
  VERIFIED: "bg-lime/60 text-accent-ink",
  FAILED: "bg-red-100 text-red-800",
  DISMISSED: "bg-paper-deep text-brand-muted",
};

/** Status pill. Wording comes from the domain so UI and server never disagree on what "done" means. */
export function ActionStatusBadge({ status }: { status: ActionStatus }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold",
        TONE[status]
      )}
    >
      {ACTION_STATUS_LABEL[status]}
    </span>
  );
}

/** Marks data from a test backend so it can never read as a real Google listing. */
export function TestDataBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-brand-muted">
      Test data
    </span>
  );
}
