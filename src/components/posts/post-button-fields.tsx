import { Field, inputClass } from "@/components/forms/field";
import { POST_BUTTONS, POST_BUTTON_LABEL, type PostButton } from "@/server/posts/button";

type PostButtonFieldsProps = {
  /** The button already chosen (editing a draft), or null for none. */
  defaultType: PostButton | null;
  /** The button's link already chosen, or null. */
  defaultUrl: string | null;
  /** Whether the listing has a phone number; Call dials it, so it is only offered with one. */
  hasPhone: boolean;
};

const selectClass = `${inputClass} appearance-auto`;

/**
 * The button under a Google post: a choice (Call now, Book, Order online, Shop, Sign up, Learn more or
 * none) and the link it opens. Call needs no link and dials the listing's number. Plain form fields,
 * read by the server (`callToActionType`, `callToActionUrl`), so no script is needed.
 */
export function PostButtonFields({ defaultType, defaultUrl, hasPhone }: PostButtonFieldsProps) {
  return (
    <>
      <Field
        label="Button"
        htmlFor="callToActionType"
        hint="A button under the post. Offer posts have none: Google ignores it."
      >
        <select
          id="callToActionType"
          name="callToActionType"
          defaultValue={defaultType ?? "NONE"}
          className={selectClass}
        >
          <option value="NONE">No button</option>
          {POST_BUTTONS.filter((button) => button !== "CALL" || hasPhone || defaultType === "CALL").map(
            (button) => (
              <option key={button} value={button}>
                {POST_BUTTON_LABEL[button]}
              </option>
            )
          )}
        </select>
      </Field>
      <Field
        label="Button link"
        htmlFor="callToActionUrl"
        hint={
          hasPhone
            ? "Where the button goes. Not needed for Call now, which dials your Google profile's number."
            : "Where the button goes. Add a phone number to your profile to use Call now."
        }
      >
        <input
          id="callToActionUrl"
          name="callToActionUrl"
          type="url"
          inputMode="url"
          autoComplete="url"
          placeholder="https://"
          defaultValue={defaultUrl ?? ""}
          className={inputClass}
        />
      </Field>
    </>
  );
}
