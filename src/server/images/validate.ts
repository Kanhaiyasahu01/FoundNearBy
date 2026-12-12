import type { ImageContentType } from "@/server/images/types";

/** Smallest file Google accepts for a post photo (bytes). */
export const IMAGE_MIN_BYTES = 10 * 1024;
/** Largest file Google accepts for a post photo (bytes). */
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Google needs the short edge to be at least this many pixels. */
export const IMAGE_MIN_EDGE = 250;
/** Decompression-bomb guard: refuse absurd pixel counts before hosting. */
const IMAGE_MAX_PIXELS = 25_000_000;

export type InspectedImage = {
  contentType: ImageContentType;
  width: number;
  height: number;
};

export type InspectResult =
  | { ok: true; image: InspectedImage }
  | { ok: false; error: string };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function u16(b: Uint8Array, i: number): number {
  return (b[i] << 8) | b[i + 1];
}

function u32(b: Uint8Array, i: number): number {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}

function pngSize(b: Uint8Array): { width: number; height: number } | null {
  // IHDR is always the first chunk: 8 signature + 4 length + 4 type + w + h.
  if (b.length < 24) return null;
  return { width: u32(b, 16), height: u32(b, 20) };
}

/** Walk JPEG markers to the first start-of-frame, which carries the size. */
function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    // Standalone markers have no length.
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    const isSof =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isSof) return { height: u16(b, i + 5), width: u16(b, i + 7) };
    i += 2 + u16(b, i + 2);
  }
  return null;
}

/**
 * Decide what an uploaded file really is from its bytes (never the client's
 * filename or MIME type) and check Google's photo rules before we host it.
 * Pure, so every rejection is unit-tested without a store.
 */
export function inspectImage(bytes: Uint8Array): InspectResult {
  if (bytes.length < IMAGE_MIN_BYTES) {
    return { ok: false, error: "That photo is too small. Use one over 10 KB." };
  }
  if (bytes.length > IMAGE_MAX_BYTES) {
    return { ok: false, error: "That photo is over 5 MB. Pick a smaller one." };
  }

  let contentType: ImageContentType;
  let size: { width: number; height: number } | null;
  if (PNG_SIGNATURE.every((v, i) => bytes[i] === v)) {
    contentType = "image/png";
    size = pngSize(bytes);
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    contentType = "image/jpeg";
    size = jpegSize(bytes);
  } else {
    return { ok: false, error: "Use a JPG or PNG photo." };
  }

  if (!size || size.width < 1 || size.height < 1) {
    return { ok: false, error: "We couldn't read that photo. Try another." };
  }
  if (Math.min(size.width, size.height) < IMAGE_MIN_EDGE) {
    return {
      ok: false,
      error: `Photos need at least ${IMAGE_MIN_EDGE}px on the short side.`,
    };
  }
  if (size.width * size.height > IMAGE_MAX_PIXELS) {
    return { ok: false, error: "That photo is too large. Pick a smaller one." };
  }
  return { ok: true, image: { contentType, ...size } };
}
