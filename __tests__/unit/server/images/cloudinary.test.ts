import { readCloudinaryConfig } from "@/server/images/cloudinary/config";
import {
  CloudinaryImageStore,
  signCloudinaryParams,
} from "@/server/images/cloudinary/store";
import { getImageStore } from "@/server/images/factory";
import { ImageStoreError } from "@/server/images/types";

const env = {
  IMAGE_STORE: "cloudinary",
  CLOUDINARY_CLOUD_NAME: "demo-cloud",
  CLOUDINARY_API_KEY: "123456789012345",
  CLOUDINARY_API_SECRET: "top-secret-value",
};

const config = readCloudinaryConfig(env)!;
const input = {
  bytes: new Uint8Array([1, 2, 3]),
  contentType: "image/jpeg" as const,
  folder: "foundnearby/biz_1",
};

function ok(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

const goodBody = {
  public_id: "foundnearby/biz_1/abc",
  secure_url: "https://res.cloudinary.com/demo-cloud/image/upload/v1/foundnearby/biz_1/abc.jpg",
  width: 1600,
  height: 1200,
  bytes: 210_000,
};

describe("signCloudinaryParams", () => {
  it("signs sorted k=v pairs with the secret appended (SHA-1 hex)", () => {
    expect(
      signCloudinaryParams(
        { transformation: "c_limit,w_1600", timestamp: "1315060510", public_id: "sample" },
        "abcd"
      )
    ).toBe("ca1f28b27fc450db4049207becf083d414cef027");
  });
});

describe("getImageStore (fail closed)", () => {
  it("returns the Cloudinary store only when selected and fully configured", () => {
    expect(getImageStore(env)?.id).toBe("cloudinary");
  });

  it.each([
    ["unset", {}],
    ["unknown backend", { ...env, IMAGE_STORE: "ftp" }],
    ["missing secret", { ...env, CLOUDINARY_API_SECRET: "" }],
    ["missing key", { ...env, CLOUDINARY_API_KEY: undefined }],
    ["malformed cloud name", { ...env, CLOUDINARY_CLOUD_NAME: "evil.com/x" }],
    ["malformed api key", { ...env, CLOUDINARY_API_KEY: "abc" }],
  ])("is off for %s", (_name, e) => {
    expect(getImageStore(e)).toBeNull();
  });
});

describe("CloudinaryImageStore.upload", () => {
  it("sends a signed multipart upload and returns the verified URL", async () => {
    const fetchImpl = jest.fn(async () => ok(goodBody));
    const store = new CloudinaryImageStore(config, fetchImpl as unknown as typeof fetch, () => 1_700_000_000_000);

    const stored = await store.upload(input);

    expect(stored).toEqual({
      ref: goodBody.public_id,
      url: goodBody.secure_url,
      width: 1600,
      height: 1200,
      bytes: 210_000,
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.cloudinary.com/v1_1/demo-cloud/image/upload");
    const form = init.body as FormData;
    expect(form.get("api_key")).toBe(config.apiKey);
    expect(form.get("timestamp")).toBe("1700000000");
    expect(String(form.get("public_id"))).toMatch(/^foundnearby\/biz_1\/[0-9a-f-]{36}$/);
    expect(form.get("file")).toBeInstanceOf(Blob);
    // The secret signs the request but is never sent.
    expect([...form.values()].map(String)).not.toContain(config.apiSecret);
    expect(form.get("signature")).toBe(
      signCloudinaryParams(
        {
          public_id: String(form.get("public_id")),
          timestamp: "1700000000",
          transformation: String(form.get("transformation")),
        },
        config.apiSecret
      )
    );
  });

  it.each([
    ["an HTTP error", () => ok({ error: { message: "bad" } }, 401)],
    ["an unreadable body", () => new Response("not json", { status: 200 })],
    ["a response missing fields", () => ok({ public_id: "x" })],
    ["a foreign host", () => ok({ ...goodBody, secure_url: "https://evil.example/demo-cloud/x.jpg" })],
    ["another cloud's path", () => ok({ ...goodBody, secure_url: "https://res.cloudinary.com/other/x.jpg" })],
    ["a plain-http URL", () => ok({ ...goodBody, secure_url: "http://res.cloudinary.com/demo-cloud/x.jpg" })],
  ])("throws ImageStoreError for %s, never leaking the secret", async (_name, respond) => {
    const store = new CloudinaryImageStore(
      config,
      (async () => respond()) as unknown as typeof fetch
    );
    const error = await store.upload(input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImageStoreError);
    expect(String((error as Error).message)).not.toContain(config.apiSecret);
  });

  it("wraps network failures without exposing details", async () => {
    const store = new CloudinaryImageStore(config, (async () => {
      throw new TypeError("fetch failed: secret in url?");
    }) as unknown as typeof fetch);
    const error = (await store.upload(input).catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(ImageStoreError);
    expect(error.message).toBe("Cloudinary upload failed (TypeError)");
  });
});

describe("CloudinaryImageStore.delete", () => {
  it("sends a signed destroy call for the asset and clears the CDN copy", async () => {
    const fetchImpl = jest.fn(async () => ok({ result: "ok" }));
    const store = new CloudinaryImageStore(config, fetchImpl as unknown as typeof fetch, () => 1_700_000_000_000);

    await store.delete("foundnearby/biz_1/abc");

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.cloudinary.com/v1_1/demo-cloud/image/destroy");
    const form = init.body as FormData;
    expect(form.get("public_id")).toBe("foundnearby/biz_1/abc");
    expect(form.get("invalidate")).toBe("true");
    expect(form.get("api_key")).toBe(config.apiKey);
    expect(form.get("signature")).toBe(
      signCloudinaryParams({ invalidate: "true", public_id: "foundnearby/biz_1/abc", timestamp: "1700000000" }, config.apiSecret)
    );
    // The secret signs the request but is never sent.
    expect([...form.values()].map(String)).not.toContain(config.apiSecret);
  });

  it("treats an asset that is already gone as removed", async () => {
    const store = new CloudinaryImageStore(config, (async () => ok({ result: "not found" })) as unknown as typeof fetch);
    await expect(store.delete("foundnearby/biz_1/gone")).resolves.toBeUndefined();
  });

  it.each([
    ["an HTTP error", () => ok({ error: { message: "bad" } }, 401)],
    ["an unreadable body", () => new Response("nope", { status: 200 })],
    ["an unexpected result", () => ok({ result: "error" })],
  ])("throws ImageStoreError for %s, never leaking the secret", async (_name, respond) => {
    const store = new CloudinaryImageStore(config, (async () => respond()) as unknown as typeof fetch);
    const error = (await store.delete("x").catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(ImageStoreError);
    expect(error.message).not.toContain(config.apiSecret);
  });
});
