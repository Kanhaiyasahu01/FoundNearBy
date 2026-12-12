import { connection } from "next/server";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { submitEnquiryAction } from "@/server/enquiries/actions";
import { issueFormToken } from "@/server/enquiries/form-token";
import {
  LEAD_MESSAGE_MAX,
  LEAD_NAME_MAX,
} from "@/server/enquiries/payload";

type EnquiryFormProps = {
  token: string;
  businessName: string;
  services: readonly string[];
  error?: string;
};

/**
 * Public enquiry form (server-rendered). Only SubmitButton is a client leaf.
 * Hidden formToken is signed; honeypot field `company` stays empty for humans.
 * Awaits `connection()` so Date.now() in the token is request-time, not
 * prerender.
 */
export async function EnquiryForm({
  token,
  businessName,
  services,
  error,
}: EnquiryFormProps) {
  await connection();
  const formToken = issueFormToken();

  return (
    <form
      action={submitEnquiryAction}
      className="relative mt-6 flex flex-col gap-4 rounded-3xl border border-line bg-card p-5"
    >
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="formToken" value={formToken} />
      {/* Honeypot: real users never fill this; bots often do. */}
      <div className="absolute -left-[9999px]" aria-hidden>
        <label htmlFor="company">Company</label>
        <input id="company" name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <h2 className="font-display text-lg font-semibold text-ink">
        Send an enquiry
      </h2>
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}

      <Field label="Your name" htmlFor="name">
        <input
          id="name"
          name="name"
          required
          maxLength={LEAD_NAME_MAX}
          autoComplete="name"
          className={inputClass}
        />
      </Field>
      <Field
        label="Phone or WhatsApp"
        htmlFor="phone"
        hint="So they can reach you back."
      >
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          required
          autoComplete="tel"
          placeholder="98765 43210"
          className={inputClass}
        />
      </Field>
      {services.length > 0 ? (
        <Field label="Service" htmlFor="serviceName" optional>
          <select
            id="serviceName"
            name="serviceName"
            defaultValue=""
            className={inputClass}
          >
            <option value="">Any / not sure</option>
            {services.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label="Message" htmlFor="message" optional>
        <textarea
          id="message"
          name="message"
          rows={4}
          maxLength={LEAD_MESSAGE_MAX}
          className={`${inputClass} h-auto py-3`}
          placeholder="What do you need?"
        />
      </Field>

      <label className="flex min-h-11 items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          name="consent"
          value="on"
          required
          className="mt-1 size-5 shrink-0 rounded border-line"
        />
        <span>
          I agree {businessName} may contact me about this enquiry.
        </span>
      </label>
      <p className="text-xs text-brand-muted">
        Your number is only used to reply to this enquiry. You can ask them to
        delete it any time.
      </p>

      <SubmitButton pendingLabel="Sending…" className={`${primaryButtonClass} w-full`}>
        Send enquiry
      </SubmitButton>
    </form>
  );
}
