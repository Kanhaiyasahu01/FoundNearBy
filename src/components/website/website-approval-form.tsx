import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { approveActionAction } from "@/server/actions/actions";
import { WEBSITE_INSTRUCTIONS_MAX } from "@/server/website/payload";

type WebsiteApprovalFormProps = {
  actionId: string;
  /** The note already on the proposal (a test run or the owner's earlier note); empty when none. */
  note: string;
  /** The hidden queue fields of the Ready queue, when the owner came from it. */
  queueFields: React.ReactNode;
};

/**
 * The approval card for "Build your website": says in plain words what will happen, takes one optional note
 * for the builder, and approves. Server component; the only client code is the submit button.
 */
export function WebsiteApprovalForm({ actionId, note, queueFields }: WebsiteApprovalFormProps) {
  return (
    <form action={approveActionAction} className="flex flex-col gap-3">
      <input type="hidden" name="actionId" value={actionId} />
      {queueFields}
      <div className="rounded-2xl border border-line bg-card p-4 text-sm text-ink">
        <p className="font-semibold">What happens when you approve</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-brand-muted">
          <li>We build a simple website from your business details: name, address, hours, services and your own photos.</li>
          <li>It publishes a public page, so you will be asked before anything goes live.</li>
          <li>You can change everything afterwards in the website builder.</li>
        </ul>
      </div>
      <Field label="Anything you want on it? (optional)" htmlFor="instructions" hint="For example: show our menu, add a delivery section.">
        <textarea
          id="instructions"
          name="instructions"
          defaultValue={note}
          rows={3}
          maxLength={WEBSITE_INSTRUCTIONS_MAX}
          className={`${inputClass} h-auto py-3`}
        />
      </Field>
      <SubmitButton pendingLabel="Approving…" className={primaryButtonClass}>
        Approve and build my website
      </SubmitButton>
    </form>
  );
}
