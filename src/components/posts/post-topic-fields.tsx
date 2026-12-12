import { Field, inputClass } from "@/components/forms/field";
import {
  POST_COUPON_MAX,
  POST_EVENT_TITLE_MAX,
  POST_TERMS_MAX,
} from "@/server/posts/payload";

/**
 * Optional "Offer or event" section of the post composer. Server-rendered and
 * JS-free: it lives in a <details> (closed inputs are still submitted), and
 * the Post type select decides whether the server reads the fields at all.
 * Every value is typed by the owner; nothing here is model-written.
 */
export function PostTopicFields() {
  return (
    <details className="rounded-2xl border border-line px-4 py-1 open:pb-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink">
        Offer or event (optional)
      </summary>
      <div className="mt-2 flex flex-col gap-4">
        <Field
          label="Post type"
          htmlFor="topic"
          hint="An offer or event is sent with a title and dates, exactly as you type them."
        >
          <select
            id="topic"
            name="topic"
            defaultValue="update"
            className={inputClass}
          >
            <option value="update">Update (default)</option>
            <option value="offer">Offer</option>
            <option value="event">Event</option>
          </select>
        </Field>
        <Field label="Title" htmlFor="eventTitle" optional>
          <input
            id="eventTitle"
            name="eventTitle"
            maxLength={POST_EVENT_TITLE_MAX}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts" htmlFor="eventStartDate" optional>
            <input
              id="eventStartDate"
              name="eventStartDate"
              type="date"
              className={inputClass}
            />
          </Field>
          <Field label="Start time" htmlFor="eventStartTime" optional>
            <input
              id="eventStartTime"
              name="eventStartTime"
              type="time"
              className={inputClass}
            />
          </Field>
          <Field label="Ends" htmlFor="eventEndDate" optional>
            <input
              id="eventEndDate"
              name="eventEndDate"
              type="date"
              className={inputClass}
            />
          </Field>
          <Field label="End time" htmlFor="eventEndTime" optional>
            <input
              id="eventEndTime"
              name="eventEndTime"
              type="time"
              className={inputClass}
            />
          </Field>
        </div>
        <Field
          label="Coupon code"
          htmlFor="offerCode"
          optional
          hint="Offers only."
        >
          <input
            id="offerCode"
            name="offerCode"
            maxLength={POST_COUPON_MAX}
            autoCapitalize="characters"
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <Field
          label="Redeem link"
          htmlFor="offerUrl"
          optional
          hint="Offers only."
        >
          <input
            id="offerUrl"
            name="offerUrl"
            type="url"
            inputMode="url"
            placeholder="https://"
            className={inputClass}
          />
        </Field>
        <Field label="Terms" htmlFor="offerTerms" optional hint="Offers only.">
          <textarea
            id="offerTerms"
            name="offerTerms"
            rows={3}
            maxLength={POST_TERMS_MAX}
            className={`${inputClass} h-auto py-3`}
          />
        </Field>
      </div>
    </details>
  );
}
