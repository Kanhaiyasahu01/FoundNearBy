/**
 * @jest-environment node
 */

const findMany = jest.fn();
const count = jest.fn();
const create = jest.fn();
const deleteMany = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    replyTemplate: {
      findMany: (...args: unknown[]) => findMany(...args),
      count: (...args: unknown[]) => count(...args),
      create: (...args: unknown[]) => create(...args),
      deleteMany: (...args: unknown[]) => deleteMany(...args),
    },
  },
}));

import {
  createReplyTemplate,
  deleteReplyTemplate,
  listReplyTemplates,
} from "@/server/reputation/templates";

describe("reply templates", () => {
  beforeEach(() => {
    findMany.mockReset();
    count.mockReset();
    create.mockReset();
    deleteMany.mockReset();
  });

  it("lists templates for a business", async () => {
    findMany.mockResolvedValue([
      { id: "t1", title: "Thanks", body: "Thank you!", sortOrder: 0 },
    ]);
    await expect(listReplyTemplates("b1")).resolves.toEqual([
      { id: "t1", title: "Thanks", body: "Thank you!", sortOrder: 0 },
    ]);
  });

  it("rejects empty title/body", async () => {
    await expect(
      createReplyTemplate("b1", { title: " ", body: "ok" })
    ).resolves.toMatchObject({ error: expect.any(String) });
    expect(create).not.toHaveBeenCalled();
  });

  it("caps at 30 templates", async () => {
    count.mockResolvedValue(30);
    await expect(
      createReplyTemplate("b1", { title: "More", body: "Body" })
    ).resolves.toMatchObject({ error: expect.stringContaining("30") });
    expect(create).not.toHaveBeenCalled();
  });

  it("creates when under the cap", async () => {
    count.mockResolvedValue(1);
    create.mockResolvedValue({
      id: "t2",
      title: "Thanks",
      body: "Thank you!",
      sortOrder: 1,
    });
    await expect(
      createReplyTemplate("b1", { title: "Thanks", body: "Thank you!" })
    ).resolves.toEqual({
      id: "t2",
      title: "Thanks",
      body: "Thank you!",
      sortOrder: 1,
    });
  });

  it("deletes scoped to business", async () => {
    deleteMany.mockResolvedValue({ count: 1 });
    await deleteReplyTemplate("b1", "t1");
    expect(deleteMany).toHaveBeenCalledWith({
      where: { id: "t1", businessId: "b1" },
    });
  });
});
