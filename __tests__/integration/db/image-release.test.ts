import { describeWithTestDatabase } from "@tests/helpers/test-database";

// Only the hosting backend is faked; the database is real.
const remove = jest.fn();
jest.mock("@/server/images/factory", () => ({
  getImageStore: () => ({ id: "fake", upload: jest.fn(), delete: (...args: unknown[]) => remove(...args) }),
}));

const run = `ir_${Date.now().toString(36)}`;

describeWithTestDatabase("releasing hosted photos (real database)", () => {
  const orgIds: string[] = [];

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: { name: `${run}-${label}`, businesses: { create: { name: `${run}-${label}`, category: "Cafe", type: "STOREFRONT" } } },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  async function seedImage(businessId: string, ref: string, createdAt = new Date()) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.imageAsset.create({
      data: { businessId, store: "fake", ref, url: `https://res.example.com/${ref}.jpg`, width: 800, height: 600, bytes: 50_000, contentType: "image/jpeg", createdAt },
      select: { id: true, url: true },
    });
  }

  beforeEach(() => {
    remove.mockReset();
    remove.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("removes the photo from the host and forgets it once Google has its own copy", async () => {
    const { releaseImage } = await import("@/server/images/release");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("ok");
    const image = await seedImage(businessId, `${run}-a`);

    expect(await releaseImage(businessId, image.url)).toBe(true);
    expect(remove).toHaveBeenCalledWith(`${run}-a`);
    expect(await prisma.imageAsset.count({ where: { id: image.id } })).toBe(0);
  });

  it("ignores a link that is not one of this business's uploads (a pasted link, another business's photo)", async () => {
    const { releaseImage } = await import("@/server/images/release");
    const { prisma } = await import("@/lib/prisma");
    const mine = await seedBusiness("mine");
    const other = await seedBusiness("other");
    const theirs = await seedImage(other, `${run}-b`);

    expect(await releaseImage(mine, theirs.url)).toBe(false);
    expect(await releaseImage(mine, "https://lh3.googleusercontent.com/some-photo")).toBe(false);
    expect(await releaseImage(mine, null)).toBe(false);
    expect(remove).not.toHaveBeenCalled();
    expect(await prisma.imageAsset.count({ where: { id: theirs.id } })).toBe(1);
  });

  it("keeps the record when the host cannot delete it, so the daily sweep tries again", async () => {
    const { releaseImage } = await import("@/server/images/release");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("fail");
    const image = await seedImage(businessId, `${run}-c`);
    remove.mockRejectedValue(new Error("host down"));

    expect(await releaseImage(businessId, image.url)).toBe(false);
    expect(await prisma.imageAsset.count({ where: { id: image.id } })).toBe(1);
  });

  it("the daily sweep removes photos nobody used for a long time and leaves recent ones", async () => {
    const { sweepStaleImages, STALE_IMAGE_DAYS } = await import("@/server/images/release");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("sweep");
    const old = await seedImage(businessId, `${run}-old`, new Date(Date.now() - (STALE_IMAGE_DAYS + 5) * 86_400_000));
    const fresh = await seedImage(businessId, `${run}-fresh`);

    await sweepStaleImages();

    expect(remove).toHaveBeenCalledWith(`${run}-old`);
    expect(remove).not.toHaveBeenCalledWith(`${run}-fresh`);
    expect(await prisma.imageAsset.count({ where: { id: old.id } })).toBe(0);
    expect(await prisma.imageAsset.count({ where: { id: fresh.id } })).toBe(1);
  });
});
