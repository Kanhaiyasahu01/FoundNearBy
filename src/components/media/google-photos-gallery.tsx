import { Suspense } from "react";
import { ContentSkeleton } from "@/components/app/app-shell";
import { VerifyFirstNote } from "@/components/business/verify-first-note";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { PostPhoto } from "@/components/posts/post-photo";
import { resolveGbpRead } from "@/server/actions/gbp-target";
import { getWorkspace } from "@/server/business/access";
import { GbpError } from "@/server/channels/gbp/errors";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { GbpMediaItem } from "@/server/channels/gbp/types";
import { mediaCategoryLabel } from "@/server/media/payload";

/** Most photos shown per category; the rest are counted, not rendered, to keep the page light. */
const PER_CATEGORY = 12;

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <section
      id="photos-on-google"
      className="mt-8 rounded-3xl border border-line bg-card p-5 sm:p-8"
    >
      <h2 className="font-display text-lg font-semibold text-ink">Photos on Google</h2>
      <p className="mt-1 text-sm text-brand-muted">
        What your Google profile shows now, read from Google. Customers can add photos too; those
        are marked.
      </p>
      <div className="mt-5 flex flex-col gap-5">{children}</div>
    </section>
  );
}

/** Group photos by their category label, in the order each first appears (newest first from Google). */
function groupByCategory(items: readonly GbpMediaItem[]): Map<string, GbpMediaItem[]> {
  const groups = new Map<string, GbpMediaItem[]>();
  for (const item of items) {
    const label = mediaCategoryLabel(item.category);
    groups.set(label, [...(groups.get(label) ?? []), item]);
  }
  return groups;
}

/** Loads the live photo list, so it sits behind Suspense and never blocks the upload form. */
async function GalleryBody() {
  const workspace = await getWorkspace();
  const business = workspace?.business ?? null;
  const externalRef = business?.location?.channels.find(
    (c) => c.channel === "GOOGLE_BUSINESS_PROFILE" && c.status === "CONNECTED"
  )?.externalId;
  const provider = getGbpProvider();
  if (!workspace || !business || !externalRef || !provider) return null;
  if (provider.capabilities().media !== "supported") return null;

  // An unverified listing: no Google call is made until it is verified.
  if (!(await googleAccess(business.id)).allowed) {
    return (
      <CardShell>
        <VerifyFirstNote what="your Google photos show here" />
      </CardShell>
    );
  }

  const ready = await resolveGbpRead(workspace.organizationId, externalRef);
  if ("unavailable" in ready) return null;

  let items: readonly GbpMediaItem[] = [];
  let total: number | null = null;
  try {
    const list = await provider.listMedia(
      { organizationId: workspace.organizationId },
      ready.resourceName
    );
    items = list.items;
    total = list.total;
  } catch (cause) {
    if (!(cause instanceof GbpError)) throw cause;
    return (
      <CardShell>
        <p className="text-sm text-brand-muted">
          Could not reach Google right now. Try again in a moment.
        </p>
      </CardShell>
    );
  }

  if (items.length === 0) {
    return (
      <CardShell>
        <p className="text-sm text-brand-muted">No photos on your Google profile yet.</p>
      </CardShell>
    );
  }

  const groups = groupByCategory(items);
  return (
    <CardShell>
      <p className="text-sm font-medium text-ink">
        {total !== null && total > items.length
          ? `Showing ${items.length} of ${total} photos`
          : `${items.length} ${items.length === 1 ? "photo" : "photos"}`}
      </p>
      {[...groups].map(([label, photos]) => (
        <div key={label}>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-muted">
            {label} ({photos.length})
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {photos.slice(0, PER_CATEGORY).map((photo) => {
              const src = photo.thumbnailUrl ?? photo.googleUrl;
              return src ? (
                <li key={photo.name} className="relative">
                  <PostPhoto url={src} variant="thumb" />
                  {photo.hasAttribution ? (
                    <span className="absolute bottom-0 left-0 rounded-bl-xl rounded-tr-lg bg-ink/80 px-1.5 py-0.5 text-[10px] font-semibold text-card">
                      Customer
                    </span>
                  ) : null}
                </li>
              ) : null;
            })}
          </ul>
          {photos.length > PER_CATEGORY ? (
            <p className="mt-1 text-xs text-brand-muted">
              and {photos.length - PER_CATEGORY} more
            </p>
          ) : null}
        </div>
      ))}
    </CardShell>
  );
}

/** "Photos on Google": the listing's photos by category, read live from Google. */
export function GooglePhotosGallery() {
  return (
    <Suspense fallback={<ContentSkeleton />}>
      <GalleryBody />
    </Suspense>
  );
}
