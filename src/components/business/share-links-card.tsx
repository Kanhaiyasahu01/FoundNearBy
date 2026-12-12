import { CopyLinkButton } from "@/components/ui/copy-link-button";
import { loadConnectedPlaceId } from "@/server/reputation/review-request";
import { buildShareLinks } from "@/server/business/share-links-model";

/**
 * "Your Google links": the Maps page, directions and write-a-review links, from the place ID we already
 * hold. Nothing is sent to Google, so it needs no key and no approval. Hidden until the listing has a
 * place ID (we never guess one).
 */
export async function ShareLinksCard({ businessId, businessName }: { businessId: string; businessName: string }) {
  const links = buildShareLinks(await loadConnectedPlaceId(businessId), businessName);
  if (links.length === 0) return null;

  return (
    <section id="google-share-links" className="rounded-3xl border border-line bg-card p-5 sm:p-8">
      <h2 className="font-display text-lg font-semibold text-ink">Your Google links</h2>
      <p className="mt-1 text-sm text-brand-muted">
        Ready-made links to your Google profile. Copy one into WhatsApp, your website or a poster.
      </p>
      <ul className="mt-5 flex flex-col gap-3">
        {links.map((link) => (
          <li key={link.id} className="rounded-2xl border border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink">{link.label}</p>
            <p className="mt-0.5 text-xs text-brand-muted">{link.use}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyLinkButton url={link.url} label={link.label} />
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-5 text-sm font-semibold text-ink transition active:scale-95"
              >
                Open
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
