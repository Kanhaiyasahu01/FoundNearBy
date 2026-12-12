import { primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { approvePhotoBatchAction, dismissActionAction } from "@/server/actions/actions";
import type { ScheduledPhoto } from "@/server/media/scheduled";

const timeFormat = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function when(iso: string | null): string {
  return iso ? timeFormat.format(new Date(iso)) : "As soon as approved";
}

/**
 * The photos that have not gone to Google yet: ones waiting for the owner's approval (with one
 * "Approve all" per batch), and approved ones waiting for their time. Every photo can be removed
 * until it is sent, so approving a drip is never a one-way door.
 */
export function ScheduledPhotos({ photos }: { photos: readonly ScheduledPhoto[] }) {
  if (photos.length === 0) return null;
  const batches = [...new Set(photos.filter((p) => p.state === "waiting" && p.batchId).map((p) => p.batchId as string))];

  return (
    <section aria-labelledby="scheduled-photos" className="mt-4 rounded-3xl border border-line bg-card p-5">
      <h2 id="scheduled-photos" className="font-display text-lg font-semibold text-ink">
        Coming up ({photos.length})
      </h2>
      <p className="mt-0.5 text-xs text-brand-muted">Nothing goes to Google until you approve it. You can remove a photo any time before it is sent.</p>

      {batches.map((batchId) => {
        const count = photos.filter((p) => p.batchId === batchId && p.state === "waiting").length;
        return (
          <form key={batchId} action={approvePhotoBatchAction} className="mt-3">
            <input type="hidden" name="batchId" value={batchId} />
            <SubmitButton pendingLabel="Approving…" className={primaryButtonClass}>
              Approve {count} {count === 1 ? "photo" : "photos"} to go out on schedule
            </SubmitButton>
          </form>
        );
      })}

      <ul className="mt-3 flex flex-col gap-2.5">
        {photos.map((photo) => (
          <li key={photo.actionId} className="flex items-center gap-3 rounded-2xl border border-line p-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- our own hosted upload */}
            <img src={photo.url} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{photo.categoryLabel}</span>
              <span className="mt-0.5 block text-xs text-brand-muted">
                {photo.state === "waiting" ? "Waiting for your OK" : "Approved"} · {when(photo.scheduledFor)}
              </span>
            </span>
            <form action={dismissActionAction}>
              <input type="hidden" name="actionId" value={photo.actionId} />
              <input type="hidden" name="next" value="/tools/photos" />
              <SubmitButton pendingLabel="…" className="min-h-11 rounded-full px-3 text-sm font-semibold text-brand-muted underline">
                Remove
              </SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
