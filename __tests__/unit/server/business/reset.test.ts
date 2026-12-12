import { resetBusiness } from "@/server/business/reset";

const findFirst = jest.fn();
const jobDeleteMany = jest.fn();
const businessDelete = jest.fn();
const businessCount = jest.fn();
const transaction = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    business: {
      findFirst: (...args: unknown[]) => findFirst(...args),
      delete: (...args: unknown[]) => businessDelete(...args),
      count: (...args: unknown[]) => businessCount(...args),
    },
    job: { deleteMany: (...args: unknown[]) => jobDeleteMany(...args) },
    $transaction: (...args: unknown[]) => transaction(...args),
  },
}));

beforeEach(() => {
  jest.resetAllMocks();
  jobDeleteMany.mockReturnValue("job-op");
  businessDelete.mockReturnValue("business-op");
  transaction.mockResolvedValue([]);
});

describe("resetBusiness", () => {
  it("refuses a business that is not in the caller's organization and deletes nothing", async () => {
    findFirst.mockResolvedValue(null);

    const result = await resetBusiness({ organizationId: "org_1", businessId: "biz_OTHER" });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(findFirst.mock.calls[0][0].where).toEqual({ id: "biz_OTHER", organizationId: "org_1" });
    expect(transaction).not.toHaveBeenCalled();
    expect(businessDelete).not.toHaveBeenCalled();
  });

  it("deletes this business and its jobs together, and nothing else", async () => {
    findFirst.mockResolvedValue({ id: "biz_1" });
    businessCount.mockResolvedValue(0);

    const result = await resetBusiness({ organizationId: "org_1", businessId: "biz_1" });

    expect(result).toEqual({ ok: true, othersRemain: false });
    expect(businessDelete).toHaveBeenCalledWith({ where: { id: "biz_1" } });
    expect(jobDeleteMany).toHaveBeenCalledWith({ where: { payload: { path: ["businessId"], equals: "biz_1" } } });
    // One transaction: the business and its jobs go together or not at all.
    expect(transaction).toHaveBeenCalledWith(["job-op", "business-op"]);
  });

  it("says when other businesses remain on the account", async () => {
    findFirst.mockResolvedValue({ id: "biz_1" });
    businessCount.mockResolvedValue(2);

    expect(await resetBusiness({ organizationId: "org_1", businessId: "biz_1" })).toEqual({ ok: true, othersRemain: true });
    expect(businessCount).toHaveBeenCalledWith({ where: { organizationId: "org_1" } });
  });
});
