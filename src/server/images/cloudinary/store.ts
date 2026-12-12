import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  CLOUDINARY_API_HOST,
  type CloudinaryConfig,
} from "@/server/images/cloudinary/config";
import {
  ImageStoreError,
  type ImageStore,
  type ImageUploadInput,
  type StoredImage,
} from "@/server/images/types";

/**
 * Applied while uploading, so the hosted asset is already web-sized (and well
 * under Google's 5 MB cap). `c_limit` only ever shrinks and keeps the aspect
 * ratio; Google does its own 4:3 crop, so the owner's framing is preserved.
 */
const INCOMING_TRANSFORMATION = "c_limit,w_1600,h_1600,q_auto:good";

const responseSchema = z.object({
  public_id: z.string().min(1),
  secure_url: z.string().url(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bytes: z.number().int().positive(),
});

/**
 * Cloudinary signs an upload as `sha1(sorted "k=v" pairs joined by & + secret)`
 * over every parameter except the file, key and resource type. Exported for the
 * unit test that pins the algorithm.
 */
export function signCloudinaryParams(
  params: Record<string, string>,
  apiSecret: string
): string {
  const payload = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(payload + apiSecret).digest("hex");
}

/**
 * Hosts photos on Cloudinary with a server-side signed upload. The API secret
 * never leaves this class (not logged, not in errors, not sent to the browser).
 */
export class CloudinaryImageStore implements ImageStore {
  readonly id = "cloudinary";

  constructor(
    private readonly config: CloudinaryConfig,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now
  ) {}

  async upload(input: ImageUploadInput): Promise<StoredImage> {
    const { cloudName, apiKey, apiSecret, timeoutMs } = this.config;
    const timestamp = String(Math.floor(this.now() / 1000));
    // Slashes in the public_id become folders (fixed or dynamic folder mode).
    const publicId = `${input.folder}/${randomUUID()}`;
    const signed = {
      public_id: publicId,
      timestamp,
      transformation: INCOMING_TRANSFORMATION,
    };

    const form = new FormData();
    form.set(
      "file",
      new Blob([Uint8Array.from(input.bytes)], { type: input.contentType }),
      "photo"
    );
    form.set("api_key", apiKey);
    form.set("signature", signCloudinaryParams(signed, apiSecret));
    for (const [k, v] of Object.entries(signed)) form.set(k, v);

    let response: Response;
    try {
      response = await this.fetchImpl(
        `${CLOUDINARY_API_HOST}/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
        {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        }
      );
    } catch (error) {
      throw new ImageStoreError(
        `Cloudinary upload failed (${error instanceof Error ? error.name : "error"})`
      );
    }
    if (!response.ok) {
      throw new ImageStoreError(`Cloudinary upload failed (HTTP ${response.status})`);
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new ImageStoreError("Cloudinary returned an unreadable response");
    }
    const parsed = responseSchema.safeParse(json);
    if (!parsed.success) {
      throw new ImageStoreError("Cloudinary returned an unexpected response");
    }

    // Trust the URL only if it is on Cloudinary's delivery host for our cloud.
    const url = new URL(parsed.data.secure_url);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "res.cloudinary.com" ||
      !url.pathname.startsWith(`/${cloudName}/`)
    ) {
      throw new ImageStoreError("Cloudinary returned an unexpected URL");
    }

    return {
      ref: parsed.data.public_id,
      url: url.toString(),
      width: parsed.data.width,
      height: parsed.data.height,
      bytes: parsed.data.bytes,
    };
  }

  /**
   * Delete an asset with a signed `destroy` call (the same signing as an upload). `invalidate`
   * clears Cloudinary's CDN copy too, so the URL stops working. "not found" means it is already
   * gone, which is the goal, so it is not an error.
   */
  async delete(ref: string): Promise<void> {
    const { cloudName, apiKey, apiSecret, timeoutMs } = this.config;
    const timestamp = String(Math.floor(this.now() / 1000));
    const signed = { invalidate: "true", public_id: ref, timestamp };

    const form = new FormData();
    form.set("api_key", apiKey);
    form.set("signature", signCloudinaryParams(signed, apiSecret));
    for (const [k, v] of Object.entries(signed)) form.set(k, v);

    let response: Response;
    try {
      response = await this.fetchImpl(`${CLOUDINARY_API_HOST}/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new ImageStoreError(`Cloudinary delete failed (${error instanceof Error ? error.name : "error"})`);
    }
    if (!response.ok) throw new ImageStoreError(`Cloudinary delete failed (HTTP ${response.status})`);
    const parsed = z.object({ result: z.string() }).safeParse(await response.json().catch(() => null));
    if (!parsed.success || (parsed.data.result !== "ok" && parsed.data.result !== "not found")) {
      throw new ImageStoreError("Cloudinary did not confirm the delete");
    }
  }
}
