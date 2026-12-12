/**
 * @jest-environment node
 */
import {
  localCreateMedia,
  localDeleteMedia,
  localGetMedia,
  localListMedia,
  resetLocalMediaStore,
} from "@/server/channels/gbp/local/media-store";

describe("local media store", () => {
  beforeEach(() => {
    resetLocalMediaStore();
  });

  it("creates, lists, gets, and deletes a photo", () => {
    const created = localCreateMedia("locations/1", {
      mediaFormat: "PHOTO",
      sourceUrl: "https://cdn.example.com/a.jpg",
      description: "Storefront",
    });
    expect(created.name).toContain("/media/");
    expect(localListMedia("locations/1")).toHaveLength(1);
    expect(localGetMedia(created.name)?.description).toBe("Storefront");
    expect(localDeleteMedia(created.name)).toBe(true);
    expect(localGetMedia(created.name)).toBeNull();
  });
});
