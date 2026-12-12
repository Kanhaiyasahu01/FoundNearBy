"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

type ReviewRequestQrProps = {
  url: string;
};

/**
 * Client leaf: render a QR data URL for the shareable review-request link.
 * Phone-first share path; fails soft if canvas is unavailable.
 */
export function ReviewRequestQr({ url }: ReviewRequestQrProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(url, {
      margin: 1,
      width: 200,
      errorCorrectionLevel: "M",
      color: { dark: "#0a0a0a", light: "#ffffff" },
    }).then((next) => {
      if (!cancelled) setDataUrl(next);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!dataUrl) {
    return (
      <div
        aria-hidden
        className="size-[200px] animate-pulse rounded-2xl bg-paper-deep"
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- data URL from qrcode
    <img
      src={dataUrl}
      alt="QR code for your Google review link"
      width={200}
      height={200}
      className="rounded-2xl border border-line bg-card p-2"
    />
  );
}
