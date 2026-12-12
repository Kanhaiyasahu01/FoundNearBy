"use client";

import { ImagePlusIcon, LoaderCircleIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { createPhotoDripAction } from "@/server/media/drip-actions";
import {
  CAPTION_MAX,
  DRIP_CATEGORIES,
  DRIP_MAX_PHOTOS,
  DRIP_PACES,
  DRIP_PACE_LABEL,
  SUGGESTED_TAGS,
  TAG_MAX,
  type DripPace,
} from "@/server/media/drip-model";
import { MEDIA_CATEGORY_LABEL } from "@/server/media/payload";
import type { GbpMediaCategory } from "@/server/channels/gbp/types";

type Item = { key: string; url: string; category: GbpMediaCategory };

/** Longest edge sent to the server: big enough for Google, small enough for a mobile connection. */
const MAX_EDGE = 2048;

/**
 * Shrink a phone photo before it is sent: many phone photos are over the 5 MB limit. It is drawn to
 * a canvas (which also turns iPhone photos into plain JPEG) and saved at good quality. The server
 * still checks the bytes itself, so nothing here is trusted.
 */
async function shrink(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/**
 * "Add photos": pick several photos from the phone, say what each shows, choose how often they go out,
 * and schedule them as a steady drip. They wait for the owner's approval on this page.
 */
export function PhotoDripForm({ canUpload }: { canUpload: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [pace, setPace] = useState<DripPace>("every3days");
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function addFiles(list: FileList): Promise<void> {
    const room = DRIP_MAX_PHOTOS - items.length;
    const files = Array.from(list).slice(0, Math.max(room, 0));
    if (list.length > room) setError(`You can add up to ${DRIP_MAX_PHOTOS} photos at a time.`);
    else setError(null);
    for (const file of files) {
      setBusy((n) => n + 1);
      try {
        const body = new FormData();
        body.set("file", await shrink(file));
        const res = await fetch("/api/posts/image", { method: "POST", body });
        const json = (await res.json().catch(() => null)) as { image?: { id: string; url: string }; error?: string } | null;
        if (!res.ok || !json?.image) {
          setError(json?.error ?? "A photo could not be uploaded. Try again.");
        } else {
          const image = json.image;
          setItems((prev) => [...prev, { key: image.id, url: image.url, category: "ADDITIONAL" }]);
        }
      } catch {
        setError("A photo could not be uploaded. Check your connection and try again.");
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  if (!canUpload) {
    return <p className="rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">Photo upload isn&apos;t switched on for this app yet. Add a photo by link below.</p>;
  }

  return (
    <form action={createPhotoDripAction} className="flex flex-col gap-4">
      <label
        className={`inline-flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-card text-base font-semibold text-ink transition active:scale-[0.99] ${busy > 0 || items.length >= DRIP_MAX_PHOTOS ? "opacity-60" : ""}`}
      >
        {busy > 0 ? <LoaderCircleIcon className="size-5 animate-spin" aria-hidden /> : <ImagePlusIcon className="size-5" aria-hidden />}
        {busy > 0 ? "Uploading…" : items.length === 0 ? "Add photos" : "Add more photos"}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          disabled={busy > 0 || items.length >= DRIP_MAX_PHOTOS}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files?.length) void addFiles(e.target.files);
          }}
        />
      </label>

      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}

      <datalist id="photo-tags">
        {SUGGESTED_TAGS.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>

      {items.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {items.map((item, index) => (
            <li key={item.key} className="flex flex-col gap-2 rounded-2xl border border-line p-2">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- our own hosted upload */}
                <img src={item.url} alt={`Photo ${index + 1}`} className="size-16 shrink-0 rounded-xl object-cover" />
                <input type="hidden" name="url" value={item.url} />
                <select
                  name="category"
                  value={item.category}
                  onChange={(e) => setItems((prev) => prev.map((p) => (p.key === item.key ? { ...p, category: e.target.value as GbpMediaCategory } : p)))}
                  aria-label={`What photo ${index + 1} shows`}
                  className={`${inputClass} min-w-0 flex-1`}
                >
                  {DRIP_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {MEDIA_CATEGORY_LABEL[category]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setItems((prev) => prev.filter((p) => p.key !== item.key))}
                  aria-label={`Remove photo ${index + 1}`}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-brand-muted active:bg-lime/30"
                >
                  <XIcon className="size-5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  name="tag"
                  list="photo-tags"
                  maxLength={TAG_MAX}
                  autoComplete="off"
                  placeholder="Tag (private), e.g. diwali"
                  aria-label={`Private tag for photo ${index + 1}`}
                  className={inputClass}
                />
                <input
                  name="caption"
                  maxLength={CAPTION_MAX}
                  autoComplete="off"
                  placeholder="Caption (shown on Google)"
                  aria-label={`Caption for photo ${index + 1}`}
                  className={inputClass}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-brand-muted">Pick up to {DRIP_MAX_PHOTOS} photos. Google likes at least three each of outside, inside, products and your team.</p>
      )}

      {items.length > 0 ? (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-brand-muted">How often should they go out?</span>
            <select name="pace" value={pace} onChange={(e) => setPace(e.target.value as DripPace)} className={inputClass}>
              {DRIP_PACES.map((value) => (
                <option key={value} value={value}>
                  {DRIP_PACE_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton pendingLabel="Scheduling…" className={primaryButtonClass}>
            Schedule {items.length} {items.length === 1 ? "photo" : "photos"}
          </SubmitButton>
          <p className="text-xs text-brand-muted">Nothing goes to Google yet. You approve them on this page first.</p>
        </>
      ) : null}
    </form>
  );
}
