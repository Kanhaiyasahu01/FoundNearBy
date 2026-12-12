import { fakePng } from "@tests/helpers/image-bytes";
import { describeWithTestDatabase } from "@tests/helpers/test-database";

// Only the hosting backend is faked; validation, quota and Postgres are real.
const upload = jest.fn();
let storeOn = true;
jest.mock("@/server/images/factory", () => ({
  getImageStore: () => (storeOn ? { id: "fake", upload } : null),
}));

const run = `iu_${Date.now().toString(36)}`;

describeWithTestDatabase("post image upload (real database)", () => {
  const orgIds: string[] = [];

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: { name: `${run}-${label}`, category: "Cafe", type: "STOREFRONT" },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  beforeEach(() => {
    storeOn = true;
    upload.mockReset();
    upload.mockImplementation(async (input: { folder: string }) => ({
      ref: `${input.folder}/x`,
      url: `https://res.cloudinary.com/demo/image/upload/${input.folder}/x.png`,
      width: 1200,
      height: 900,
      bytes: 90_000,
    }));
  });

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("hosts a valid photo under the business's own folder and records it", async () => {
    const { uploadPostImage, listRecentPostImages } = await import(
      "@/server/images/upload"
    );
    const businessId = await seedBusiness("ok");
    const other = await seedBusiness("other");

    const result = await uploadPostImage(businessId, fakePng(1200, 900));

    expect(result.ok).toBe(true);
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        contentType: "image/png",
        folder: `foundnearby/${businessId}`,
      })
    );
    expect((await listRecentPostImages(businessId)).map((i) => i.url)).toHaveLength(1);
    // Another tenant never sees it.
    expect(await listRecentPostImages(other)).toEqual([]);
  });

  it("rejects bad files before touching the store or the database", async () => {
    const { uploadPostImage, listRecentPostImages } = await import(
      "@/server/images/upload"
    );
    const businessId = await seedBusiness("bad");

    const result = await uploadPostImage(businessId, new Uint8Array(20_000));

    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(upload).not.toHaveBeenCalled();
    expect(await listRecentPostImages(businessId)).toEqual([]);
  });

  it("is off (501) when no store is configured", async () => {
    const { uploadPostImage, canUploadImages } = await import("@/server/images/upload");
    const businessId = await seedBusiness("off");
    storeOn = false;

    expect(canUploadImages()).toBe(false);
    expect(await uploadPostImage(businessId, fakePng(1200, 900))).toMatchObject({
      ok: false,
      status: 501,
    });
  });

  it("caps uploads per business per day without affecting other tenants", async () => {
    const { uploadPostImage, IMAGE_UPLOADS_PER_DAY } = await import(
      "@/server/images/upload"
    );
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("quota");
    const other = await seedBusiness("quota-other");
    await prisma.imageAsset.createMany({
      data: Array.from({ length: IMAGE_UPLOADS_PER_DAY }, (_, i) => ({
        businessId,
        store: "fake",
        ref: `r${i}`,
        url: `https://res.cloudinary.com/demo/${i}.png`,
        width: 1200,
        height: 900,
        bytes: 1000,
        contentType: "image/png",
      })),
    });

    expect(await uploadPostImage(businessId, fakePng(1200, 900))).toMatchObject({
      ok: false,
      status: 429,
    });
    expect(upload).not.toHaveBeenCalled();
    expect((await uploadPostImage(other, fakePng(1200, 900))).ok).toBe(true);
  });

  it("returns 502 (and records nothing) when the store fails", async () => {
    const { uploadPostImage, listRecentPostImages } = await import(
      "@/server/images/upload"
    );
    const { ImageStoreError } = await import("@/server/images/types");
    const businessId = await seedBusiness("fail");
    upload.mockRejectedValue(new ImageStoreError("Cloudinary upload failed (HTTP 500)"));

    expect(await uploadPostImage(businessId, fakePng(1200, 900))).toMatchObject({
      ok: false,
      status: 502,
    });
    expect(await listRecentPostImages(businessId)).toEqual([]);
  });
});
