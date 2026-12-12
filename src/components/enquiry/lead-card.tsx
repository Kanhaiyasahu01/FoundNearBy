import type { LeadStatus } from "@/generated/prisma/enums";
import {
  deleteLeadAction,
  setLeadStatusAction,
} from "@/server/enquiries/actions";
import { LeadAiReply } from "@/components/enquiry/lead-ai-reply";
import { ownerReplyWhatsAppUrl, waMeDigits } from "@/server/enquiries/wa-link";
import { SubmitButton } from "@/components/ui/submit-button";

const STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  WON: "Won",
  LOST: "Lost",
};

type LeadCardProps = {
  lead: {
    id: string;
    name: string;
    phone: string;
    message: string | null;
    serviceName: string | null;
    status: LeadStatus;
    createdAt: Date;
  };
  businessName: string;
  /** Show "Write a reply with AI" (the AI is configured). */
  aiOn?: boolean;
};

/**
 * One enquiry row: call, WhatsApp reply, status forms, delete. Server-rendered;
 * the submit buttons and the AI reply box are the client leaves.
 */
export function LeadCard({ lead, businessName, aiOn = false }: LeadCardProps) {
  const replyUrl = ownerReplyWhatsAppUrl(
    lead.phone,
    lead.name,
    businessName
  );

  return (
    <li className="rounded-2xl border border-line bg-card px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{lead.name}</p>
          <p className="mt-0.5 text-xs text-brand-muted">
            {STATUS_LABEL[lead.status]} ·{" "}
            {lead.createdAt.toLocaleString("en-IN", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
            {lead.serviceName ? ` · ${lead.serviceName}` : ""}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-paper-deep px-2.5 py-1 text-xs font-semibold text-brand-muted">
          {STATUS_LABEL[lead.status]}
        </span>
      </div>
      {lead.message ? (
        <p className="mt-2 text-sm whitespace-pre-wrap text-ink">{lead.message}</p>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href={`tel:${lead.phone}`}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold text-ink active:bg-paper-deep"
        >
          Call
        </a>
        {replyUrl ? (
          <a
            href={replyUrl}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold text-ink active:bg-paper-deep"
          >
            WhatsApp
          </a>
        ) : null}
      </div>

      {aiOn ? <LeadAiReply leadId={lead.id} waDigits={waMeDigits(lead.phone)} /> : null}

      <div className="mt-3 flex flex-wrap gap-2">
        {(
          [
            ["CONTACTED", "Mark contacted"],
            ["WON", "Won"],
            ["LOST", "Lost"],
            ["NEW", "Back to new"],
          ] as const
        )
          .filter(([status]) => status !== lead.status)
          .map(([status, label]) => (
            <form key={status} action={setLeadStatusAction}>
              <input type="hidden" name="leadId" value={lead.id} />
              <input type="hidden" name="status" value={status} />
              <SubmitButton
                pendingLabel="…"
                className="inline-flex min-h-11 items-center rounded-full bg-paper-deep px-3 text-xs font-semibold text-ink"
              >
                {label}
              </SubmitButton>
            </form>
          ))}
        <form action={deleteLeadAction}>
          <input type="hidden" name="leadId" value={lead.id} />
          <SubmitButton
            pendingLabel="…"
            className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold text-red-700 dark:text-red-300"
          >
            Delete
          </SubmitButton>
        </form>
      </div>
    </li>
  );
}
