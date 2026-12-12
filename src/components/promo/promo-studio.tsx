"use client";

import { useEffect, useRef, useState } from "react";
import { drawPromo, POSTER, THEMES, VIDEO_SECONDS, type PromoArt } from "@/components/promo/draw";
import { recordPromo } from "@/components/promo/record";
import { Button } from "@/components/ui/button";
import { CopyLinkButton } from "@/components/ui/copy-link-button";

type PromoStudioProps = {
  headline: string;
  quote: string;
  quotes: readonly string[];
  caption: string;
  businessName: string;
  place: string;
  stars: number;
  /** The reviewer's first name, offered only where naming them is allowed. */
  firstName: string | null;
};

const field = "mt-1 w-full rounded-xl border border-line bg-card px-3 py-2 text-sm text-ink";

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Edit, preview and download the poster and the video. Everything is drawn on this device. */
export function PromoStudio(props: PromoStudioProps) {
  const [headline, setHeadline] = useState(props.headline);
  const [quote, setQuote] = useState(props.quote);
  const [themeId, setThemeId] = useState(THEMES[0].id);
  const [showName, setShowName] = useState(false);
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [video, setVideo] = useState<{ url: string; blob: Blob } | null>(null);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const poster = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLCanvasElement>(null);

  function art(): PromoArt {
    const root = getComputedStyle(document.body);
    const display = poster.current?.closest("[data-studio]")?.querySelector(".font-display");
    return {
      headline,
      quote,
      businessName: props.businessName,
      place: props.place,
      stars: props.stars,
      byline: showName && props.firstName ? `— ${props.firstName}, on Google` : "— A Google review",
      theme: THEMES.find((theme) => theme.id === themeId) ?? THEMES[0],
      photo,
      displayFont: display ? getComputedStyle(display).fontFamily : root.fontFamily,
      bodyFont: root.fontFamily,
    };
  }

  useEffect(() => {
    const ctx = poster.current?.getContext("2d");
    if (ctx) void document.fonts.ready.then(() => drawPromo(ctx, art(), VIDEO_SECONDS));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headline, quote, themeId, showName, photo]);

  useEffect(() => () => void (video && URL.revokeObjectURL(video.url)), [video]);

  /** Apply an edit. A recorded video no longer matches, so it is dropped. */
  function edit<T>(set: (value: T) => void, value: T): void {
    set(value);
    setVideo(null);
  }

  async function makeVideo() {
    if (!stage.current) return;
    setError(null);
    setVideo(null);
    setRecording(true);
    try {
      const blob = await recordPromo(stage.current, art());
      setVideo({ blob, url: URL.createObjectURL(blob) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The video could not be made.");
    } finally {
      setRecording(false);
    }
  }

  const extension = video?.blob.type === "video/mp4" ? "mp4" : "webm";

  return (
    <div data-studio className="mt-6 flex flex-col gap-6">
      <section className="rounded-3xl border border-line bg-card p-5">
        <label className="block text-xs font-semibold text-brand-muted">
          Headline
          <input className={field} value={headline} maxLength={48} onChange={(event) => edit(setHeadline, event.target.value)} />
        </label>
        <label className="mt-3 block text-xs font-semibold text-brand-muted">
          Line from the review
          <select className={field} value={quote} onChange={(event) => edit(setQuote, event.target.value)}>
            {props.quotes.map((line) => (
              <option key={line}>{line}</option>
            ))}
          </select>
        </label>
        <label className="mt-3 block text-xs font-semibold text-brand-muted">
          Colours
          <select className={field} value={themeId} onChange={(event) => edit(setThemeId, event.target.value)}>
            {THEMES.map((theme) => (
              <option key={theme.id} value={theme.id}>
                {theme.label}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-3 block text-xs font-semibold text-brand-muted">
          Your photo behind the words (optional, stays on this device)
          <input
            type="file"
            accept="image/*"
            className={field}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) createImageBitmap(file).then((bitmap) => edit(setPhoto, bitmap), () => setError("That photo could not be opened."));
              else edit(setPhoto, null);
            }}
          />
        </label>
        {props.firstName ? (
          <label className="mt-3 flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={showName} onChange={(event) => edit(setShowName, event.target.checked)} />
            Show the reviewer&apos;s first name
          </label>
        ) : null}
      </section>

      <section>
        <h2 className="font-display text-xl text-ink">Poster</h2>
        <canvas ref={poster} width={POSTER.width} height={POSTER.height} className="mt-3 w-full max-w-xs rounded-2xl border border-line" />
        <Button
          type="button"
          size="lg"
          className="mt-3 h-12 w-full"
          onClick={() => poster.current?.toBlob((blob) => blob && download(blob, "review-poster.png"), "image/png")}
        >
          Download poster
        </Button>
      </section>

      <section>
        <h2 className="font-display text-xl text-ink">Video</h2>
        <p className="mt-1 text-sm text-brand-muted">10 seconds, for WhatsApp status and Reels. Keep this tab open while it records.</p>
        <canvas ref={stage} width={9} height={16} className={recording ? "mt-3 w-full max-w-xs rounded-2xl" : "hidden"} />
        {video ? <video src={video.url} controls playsInline className="mt-3 w-full max-w-xs rounded-2xl border border-line" /> : null}
        <Button type="button" variant={video ? "outline" : "default"} size="lg" className="mt-3 h-12 w-full" disabled={recording} onClick={makeVideo}>
          {recording ? "Recording…" : video ? "Record again" : "Make video"}
        </Button>
        {video ? (
          <Button type="button" size="lg" className="mt-2 h-12 w-full" onClick={() => download(video.blob, `review-video.${extension}`)}>
            Download video ({extension.toUpperCase()})
          </Button>
        ) : null}
      </section>

      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}

      <section className="rounded-3xl border border-line bg-card p-5">
        <h2 className="font-display text-base text-ink">Caption</h2>
        <p className="mt-2 text-sm text-ink">{props.caption}</p>
        <div className="mt-3">
          <CopyLinkButton url={props.caption} label="caption" />
        </div>
      </section>
    </div>
  );
}
