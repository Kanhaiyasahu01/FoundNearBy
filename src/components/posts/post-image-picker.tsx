"use client";

import { useRef, useState } from "react";
import { ImagePlusIcon, LoaderCircleIcon, XIcon } from "lucide-react";
import { inputClass } from "@/components/forms/field";

type RecentImage = { id: string; url: string; width: number; height: number };

/** A photo already on the owner's Google listing (or in one of its recent posts). */
type GoogleChoice = {
  id: string;
  url: string;
  thumb: string;
  label: string;
  /** The owner's private tag for the photo, when it has one. */
  tag?: string | null;
  /** The photo's Google resource name, so its fresh address can be looked up when the post is sent. */
  mediaName?: string;
};

type PostImagePickerProps = {
  /** Server says an ImageStore is configured; otherwise only "paste a link". */
  canUpload: boolean;
  recent: readonly RecentImage[];
  /** The photo already chosen (editing a draft): shown first, and removable. */
  initialUrl?: string | null;
  /** The Google name of the already chosen photo, when it came from the listing. */
  initialMediaName?: string | null;
  /** The word a fitting photo is tagged with ("diwali"); matching photos are listed first. */
  wantedTag?: string | null;
  /** The owner's own photos on Google, so they can pick one instead of uploading. */
  googlePhotos?: readonly GoogleChoice[];
  /** Photos of the listing's recent posts, to reuse in a new one. */
  postPhotos?: readonly GoogleChoice[];
};

const ACCEPT = "image/jpeg,image/png";

/**
 * Photo field for the post composer. Owns only browser state (upload progress,
 * the chosen URL) and submits it as the hidden `imageUrl` field of the server
 * form. The server re-validates the URL, so nothing here is trusted.
 * 4:3 preview matches how Google crops post photos.
 */
export function PostImagePicker({
  canUpload,
  recent,
  googlePhotos = [],
  postPhotos = [],
  initialUrl = null,
  initialMediaName = null,
  wantedTag = null,
}: PostImagePickerProps) {
  const [url, setUrl] = useState(initialUrl ?? "");
  // The Google name only counts while the chosen photo is still the one it was picked for.
  const [picked, setPicked] = useState<{ url: string; name: string } | null>(initialUrl && initialMediaName ? { url: initialUrl, name: initialMediaName } : null);
  const photoMediaName = picked && picked.url === url ? picked.name : "";
  // "Change photo" opens the choices while a photo is attached. It closes by itself the moment the photo changes.
  const [changingFrom, setChangingFrom] = useState<string | null>(null);
  const showChoices = !url || changingFrom === url;
  const ordered = wantedTag ? [...googlePhotos].sort((a, b) => Number(b.tag === wantedTag) - Number(a.tag === wantedTag)) : googlePhotos;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setPending(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/posts/image", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as {
        image?: RecentImage;
        error?: string;
      } | null;
      if (!res.ok || !json?.image) {
        setError(json?.error ?? "Upload failed. Try again.");
        return;
      }
      setUrl(json.image.url);
    } catch {
      setError("Upload failed. Check your connection and try again.");
    } finally {
      setPending(false);
      // Allow picking the same file again after a failure.
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function onLink(value: string) {
    const v = value.trim();
    if (!v) {
      setUrl("");
      setError(null);
    } else if (/^https:\/\/\S+$/i.test(v)) {
      setUrl(v);
      setError(null);
    } else {
      setUrl("");
      setError("Photo links must start with https://");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <input type="hidden" name="imageUrl" value={url} />
      <input type="hidden" name="photoMediaName" value={photoMediaName} />
      <span className="text-sm font-semibold text-ink">
        Photo <span className="font-normal text-brand-muted">(optional)</span>
      </span>

      {url ? (
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-line bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- owner-supplied URL on any host */}
          <img
            src={url}
            alt="Selected post photo"
            className="size-full object-cover"
            onError={() => setError("That photo link didn't load. Try another.")}
          />
          <button
            type="button"
            onClick={() => setUrl("")}
            aria-label="Remove photo"
            className="absolute right-2 top-2 inline-flex size-11 items-center justify-center rounded-full bg-black/60 text-white transition active:scale-95"
          >
            <XIcon className="size-5" />
          </button>
        </div>
      ) : null}

      {url ? (
        <div className="flex flex-wrap gap-2">
          {showChoices ? (
            <button type="button" onClick={() => setChangingFrom(null)} className="min-h-11 rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink active:scale-95">
              Keep this photo
            </button>
          ) : (
            <button type="button" onClick={() => setChangingFrom(url)} className="min-h-11 rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink active:scale-95">
              Change photo
            </button>
          )}
          <button type="button" onClick={() => setUrl("")} className="min-h-11 rounded-full px-4 text-sm font-semibold text-brand-muted underline active:text-ink">
            Remove photo
          </button>
        </div>
      ) : null}

      {showChoices && canUpload ? (
        <label
          className={`inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-card text-sm font-semibold text-ink transition active:scale-[0.99] ${pending ? "opacity-60" : ""}`}
        >
          {pending ? (
            <LoaderCircleIcon className="size-4 animate-spin" />
          ) : (
            <ImagePlusIcon className="size-4" />
          )}
          {pending ? "Uploading…" : "Add a photo"}
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            disabled={pending}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
        </label>
      ) : null}

      {showChoices && recent.length > 0 ? (
        <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Recent photos">
          {recent.map((img) => (
            <li key={img.id} className="shrink-0">
              <button
                type="button"
                onClick={() => {
                  setUrl(img.url);
                  setError(null);
                }}
                aria-label="Use this photo"
                className="block size-16 overflow-hidden rounded-xl border border-line transition active:scale-95"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- store-hosted thumbnail */}
                <img
                  src={img.url}
                  alt=""
                  width={64}
                  height={64}
                  loading="lazy"
                  className="size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {showChoices && googlePhotos.length > 0 ? (
        <GoogleStrip
          title={wantedTag ? `Pick a photo already on your Google profile (“${wantedTag}” first)` : "Pick a photo already on your Google profile"}
          photos={ordered}
          onPick={(photo) => {
            setUrl(photo.url);
            setPicked(photo.mediaName ? { url: photo.url, name: photo.mediaName } : null);
            setError(null);
          }}
        />
      ) : null}
      {showChoices && postPhotos.length > 0 ? (
        <GoogleStrip title="Or reuse a photo from a recent post" photos={postPhotos} onPick={(photo) => { setUrl(photo.url); setError(null); }} />
      ) : null}

      {showChoices ? (
        <details className="text-sm" open={!canUpload && googlePhotos.length === 0}>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-ink">
            {canUpload ? "Or paste a photo link" : "Paste a photo link"}
          </summary>
          <input
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://"
            aria-label="Photo link"
            onChange={(e) => onLink(e.target.value)}
            className={inputClass}
          />
        </details>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : (
        <p className="text-xs text-brand-muted">
          JPG or PNG, at least 250px. Google shows it cropped to 4:3.
        </p>
      )}
    </div>
  );
}

/** A scrolling strip of photos already on Google; tapping one uses its Google link for the post. */
function GoogleStrip({ title, photos, onPick }: { title: string; photos: readonly GoogleChoice[]; onPick: (photo: GoogleChoice) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-brand-muted">{title}</span>
      <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label={title}>
        {photos.map((photo) => (
          <li key={photo.id} className="shrink-0">
            <button
              type="button"
              onClick={() => onPick(photo)}
              aria-label={`Use this photo: ${photo.label}`}
              className="block size-20 overflow-hidden rounded-xl border border-line transition active:scale-95"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- photo hosted by Google */}
              <img src={photo.thumb} alt="" width={80} height={80} loading="lazy" className="size-full object-cover" />
            </button>
            {photo.tag ? <span className="mt-0.5 block max-w-20 truncate text-center text-[11px] font-semibold text-brand-muted">{photo.tag}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
