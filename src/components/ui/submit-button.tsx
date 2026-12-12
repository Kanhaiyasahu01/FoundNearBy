"use client";

import { useFormStatus } from "react-dom";

type SubmitButtonProps = {
  children: React.ReactNode;
  pendingLabel: string;
  className: string;
  /** Optional accessible name when children are icon-only. */
  "aria-label"?: string;
  /** Submit to a different server action than the form's (secondary button). */
  formAction?: (formData: FormData) => void | Promise<void>;
  /** Skip native `required` checks (for example an optional "idea" box). */
  formNoValidate?: boolean;
};

export function SubmitButton({
  children,
  pendingLabel,
  className,
  "aria-label": ariaLabel,
  formAction,
  formNoValidate,
}: SubmitButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      aria-label={ariaLabel}
      formAction={formAction}
      formNoValidate={formNoValidate}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
