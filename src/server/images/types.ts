/**
 * Image hosting contract (the "ImageStore" adapter).
 *
 * Google Business Profile never accepts image bytes for a post: it fetches a
 * public https `sourceUrl` itself. So FoundNearBy needs somewhere to host an
 * owner's upload. Product code only knows `ImageStore`; which backend holds
 * the bytes (Cloudinary for the demo, S3/R2 later) is chosen by env in
 * `factory.ts` alone, exactly like the GBP provider adapter.
 */

/** Formats Google accepts for post photos. */
export type ImageContentType = "image/jpeg" | "image/png";

/** What a store needs to host one photo. Bytes are already validated. */
export type ImageUploadInput = {
  bytes: Uint8Array;
  contentType: ImageContentType;
  /**
   * Tenant-scoped path prefix chosen by the server (never the client), e.g.
   * `foundnearby/<businessId>`. Stores append their own unguessable id.
   */
  folder: string;
};

/** A hosted photo, as the store reports it after upload. */
export type StoredImage = {
  /** Store-side handle used to delete the asset later. */
  ref: string;
  /** Public https URL Google can fetch. */
  url: string;
  width: number;
  height: number;
  bytes: number;
};

/** One hosting backend. */
export type ImageStore = {
  /** Stable backend id stored with each asset (`cloudinary`, later `s3`). */
  readonly id: string;
  /**
   * Host the photo and return its public URL. A backend may normalise the
   * file (resize, re-encode) but must keep the aspect ratio. Throws
   * `ImageStoreError` on any failure; never returns a URL it could not verify.
   */
  upload(input: ImageUploadInput): Promise<StoredImage>;
  /**
   * Remove a hosted photo by its `ref`, once Google has its own copy (or the owner dropped it), so
   * the host never fills up. A photo that is already gone counts as removed. Throws
   * `ImageStoreError` on any other failure.
   */
  delete(ref: string): Promise<void>;
};

/**
 * Hosting failed (network, auth, quota, bad response). The message is safe to
 * log and never contains credentials or response bodies.
 */
export class ImageStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageStoreError";
  }
}
