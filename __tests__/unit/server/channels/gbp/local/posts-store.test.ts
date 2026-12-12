import {
  localCreatePost,
  localGetPost,
  localListPosts,
  resetLocalPostsStore,
} from "@/server/channels/gbp/local/posts-store";

describe("local posts store", () => {
  beforeEach(() => {
    resetLocalPostsStore();
  });

  it("creates, lists, and reads back a STANDARD post", () => {
    const parent = "accounts/local/locations/shop";
    const created = localCreatePost(parent, {
      summary: "Weekend hours update for walk-ins.",
      callToActionUrl: "https://example.com/hours",
    });
    expect(created.name).toContain("/localPosts/");
    expect(created.summary).toBe("Weekend hours update for walk-ins.");
    expect(localListPosts(parent)).toHaveLength(1);
    expect(localGetPost(created.name)?.summary).toBe(created.summary);
  });
});

describe("local posts store photos", () => {
  beforeEach(() => resetLocalPostsStore());

  it("keeps the photo URL on create and read-back, null when absent", () => {
    const parent = "accounts/local/locations/shop";
    const withPhoto = localCreatePost(parent, {
      summary: "New menu",
      imageUrl: " https://res.cloudinary.com/demo/image/upload/menu.jpg ",
    });
    const plain = localCreatePost(parent, { summary: "Closed Monday" });
    expect(localGetPost(withPhoto.name)?.imageUrl).toBe(
      "https://res.cloudinary.com/demo/image/upload/menu.jpg"
    );
    expect(plain.imageUrl).toBeNull();
  });
});
