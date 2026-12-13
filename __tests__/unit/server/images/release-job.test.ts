/**
 * @jest-environment node
 */

const enqueueJob = jest.fn();
jest.mock("@/server/jobs/store", () => ({ enqueueJob: (...args: unknown[]) => enqueueJob(...args) }));
const releaseImage = jest.fn();
jest.mock("@/server/images/release", () => ({ releaseImage: (...args: unknown[]) => releaseImage(...args) }));

import { handleImagesRelease, IMAGES_RELEASE_JOB, RELEASE_DELAY_MS, scheduleImageRelease } from "@/server/images/release-job";

const NOW = new Date("2026-11-24T05:00:00.000Z");
const url = "https://res.cloudinary.com/demo/image/upload/foundnearby/b1/photo.jpg";

describe("scheduleImageRelease: the hosted copy goes a day after Google confirmed, not at once", () => {
  beforeEach(() => {
    enqueueJob.mockReset();
    releaseImage.mockReset();
  });

  it("queues one delayed job per business and photo", async () => {
    await scheduleImageRelease("b1", url, NOW);
    await scheduleImageRelease("b1", url, NOW);
    const [first, second] = enqueueJob.mock.calls.map((c) => c[0]);
    expect(first.type).toBe(IMAGES_RELEASE_JOB);
    expect(first.payload).toEqual({ businessId: "b1", url });
    expect(first.runAt.getTime()).toBe(NOW.getTime() + RELEASE_DELAY_MS);
    // The same photo twice is one job; another business's job is separate.
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    await scheduleImageRelease("b2", url, NOW);
    expect(enqueueJob.mock.calls[2][0].idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it("queues nothing when there is no photo", async () => {
    await scheduleImageRelease("b1", null, NOW);
    await scheduleImageRelease("b1", undefined, NOW);
    expect(enqueueJob).not.toHaveBeenCalled();
  });

  it("the job removes the photo from the host, and refuses a malformed payload", async () => {
    await handleImagesRelease({ businessId: "b1", url }, {} as never);
    expect(releaseImage).toHaveBeenCalledWith("b1", url);
    await expect(handleImagesRelease({ nope: true }, {} as never)).rejects.toThrow(/Invalid/);
  });
});
