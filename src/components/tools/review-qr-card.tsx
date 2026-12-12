"use client";

import { CopyIcon, DownloadIcon, Share2Icon } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

type ReviewQrCardProps = {
  /** The link the QR opens: Google's review page, or FoundNearBy's short link that opens it. */
  url: string;
  businessName: string;
};

const POSTER_W = 1200;
const POSTER_H = 1600;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("QR image failed to load"));
    img.src = src;
  });
}

/** Draw `text` centred, shrinking the font until it fits `maxWidth`. */
function fitText(ctx: CanvasRenderingContext2D, text: string, y: number, maxWidth: number, startPx: number, weight: string): void {
  let size = startPx;
  do {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    size -= 4;
  } while (ctx.measureText(text).width > maxWidth && size > 28);
  ctx.fillText(text, POSTER_W / 2, y);
}

/** A printable poster as a PNG: the business name, a big QR and one plain line. */
async function buildPoster(url: string, businessName: string): Promise<Blob> {
  const qr = await loadImage(await QRCode.toDataURL(url, { margin: 1, width: 800, errorCorrectionLevel: "M", color: { dark: "#0a0a0a", light: "#ffffff" } }));
  const canvas = document.createElement("canvas");
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#0a0a0a";
  fitText(ctx, businessName, 220, POSTER_W - 160, 96, "700");
  fitText(ctx, "Loved your visit?", 380, POSTER_W - 160, 72, "600");
  ctx.drawImage(qr, (POSTER_W - 800) / 2, 480, 800, 800);
  fitText(ctx, "Scan to review us on Google", 1400, POSTER_W - 160, 64, "700");
  ctx.fillStyle = "#555555";
  fitText(ctx, "It takes about a minute. Thank you!", 1490, POSTER_W - 160, 44, "400");
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Poster failed"))), "image/png");
  });
}

const buttonClass =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60";

/**
 * The QR and the three ways to use it: share a ready poster (the phone's share sheet when it has
 * one, otherwise a download), download the poster to print, or copy the link. The QR opens the same
 * link as the message, which opens the business's Google review page.
 */
export function ReviewQrCard({ url, businessName }: ReviewQrCardProps) {
  const [qr, setQr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: "M", color: { dark: "#0a0a0a", light: "#ffffff" } }).then((next) => {
      if (!cancelled) setQr(next);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const fileName = `${businessName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "review"}-review-qr.png`;

  async function download(): Promise<void> {
    setBusy(true);
    try {
      const blob = await buildPoster(url, businessName);
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = fileName;
      anchor.click();
      URL.revokeObjectURL(href);
      setNote("Poster saved. Print it and put it at your counter.");
    } catch {
      setNote("Could not make the poster on this device. Use Copy link instead.");
    } finally {
      setBusy(false);
    }
  }

  async function share(): Promise<void> {
    setBusy(true);
    try {
      const blob = await buildPoster(url, businessName);
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `Review ${businessName} on Google: ${url}` });
        setNote(null);
      } else {
        await download();
      }
    } catch (error) {
      // Closing the share sheet is not an error.
      if (!(error instanceof DOMException && error.name === "AbortError")) setNote("Could not share. Try Download poster.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      setNote("Link copied.");
    } catch {
      setNote("Could not copy. Press and hold the link to copy it.");
    }
  }

  return (
    <div className="flex w-full flex-col items-center gap-4">
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL from qrcode
        <img src={qr} alt="QR code that opens your Google review page" width={240} height={240} className="size-60 rounded-2xl border border-line bg-white p-2" />
      ) : (
        <div aria-hidden className="size-60 animate-pulse rounded-2xl bg-paper-deep" />
      )}
      <p className="text-center text-xs text-brand-muted">Customers scan this with their phone camera and land on your Google review page.</p>
      <div className="grid w-full gap-2.5 sm:grid-cols-2">
        <button type="button" onClick={() => void share()} disabled={busy || !qr} className={`${buttonClass} bg-brand text-lime`}>
          <Share2Icon className="size-4" aria-hidden />
          Share QR poster
        </button>
        <button type="button" onClick={() => void download()} disabled={busy || !qr} className={`${buttonClass} border border-line bg-card text-ink`}>
          <DownloadIcon className="size-4" aria-hidden />
          Download to print
        </button>
      </div>
      <button type="button" onClick={() => void copy()} className={`${buttonClass} border border-line bg-card text-ink`}>
        <CopyIcon className="size-4" aria-hidden />
        Copy review link
      </button>
      <p className="min-h-4 text-center text-xs text-brand-muted" role="status">
        {note}
      </p>
    </div>
  );
}
