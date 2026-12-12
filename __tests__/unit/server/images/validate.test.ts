import { fakeJpeg, fakePng } from "@tests/helpers/image-bytes";
import {
  IMAGE_MAX_BYTES,
  inspectImage,
} from "@/server/images/validate";

describe("inspectImage", () => {
  it("accepts a PNG and reads its size from the bytes", () => {
    expect(inspectImage(fakePng(1200, 900))).toEqual({
      ok: true,
      image: { contentType: "image/png", width: 1200, height: 900 },
    });
  });

  it("accepts a JPEG, skipping earlier segments to the frame header", () => {
    expect(inspectImage(fakeJpeg(800, 600))).toEqual({
      ok: true,
      image: { contentType: "image/jpeg", width: 800, height: 600 },
    });
  });

  it("decides the type from the bytes, not from anything the client claims", () => {
    const gif = new Uint8Array(20_000);
    gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    const result = inspectImage(gif);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/JPG or PNG/);
  });

  it("rejects files outside Google's size window", () => {
    expect(inspectImage(fakePng(1200, 900, 500)).ok).toBe(false);
    expect(inspectImage(fakePng(1200, 900, IMAGE_MAX_BYTES + 1)).ok).toBe(false);
  });

  it("rejects photos whose short side is under 250px", () => {
    const result = inspectImage(fakePng(2000, 200));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/250px/);
  });

  it("rejects absurd pixel counts and unreadable headers", () => {
    expect(inspectImage(fakePng(8000, 8000)).ok).toBe(false);
    expect(inspectImage(fakePng(0, 0)).ok).toBe(false);
    const truncatedJpeg = new Uint8Array(20_000);
    truncatedJpeg.set([0xff, 0xd8, 0xff]);
    expect(inspectImage(truncatedJpeg).ok).toBe(false);
  });
});
