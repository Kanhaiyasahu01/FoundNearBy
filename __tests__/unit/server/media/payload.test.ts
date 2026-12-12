/**
 * @jest-environment node
 */
import { mediaCreatePayloadSchema } from "@/server/media/payload";

describe("mediaCreatePayloadSchema", () => {
  it("accepts https photo URLs", () => {
    expect(
      mediaCreatePayloadSchema.safeParse({
        mediaFormat: "PHOTO",
        sourceUrl: "https://cdn.example.com/photo.jpg",
        description: null,
      }).success
    ).toBe(true);
  });

  it("rejects http URLs", () => {
    expect(
      mediaCreatePayloadSchema.safeParse({
        mediaFormat: "PHOTO",
        sourceUrl: "http://cdn.example.com/photo.jpg",
      }).success
    ).toBe(false);
  });
});
