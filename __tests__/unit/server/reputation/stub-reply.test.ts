import { stubReply } from "@/server/reputation/stub-reply";

describe("stubReply", () => {
  it("uses the reviewer's first name", () => {
    expect(stubReply("Priya Nair", 5)).toContain("Thank you, Priya.");
  });

  it("does not invent a name when there is none", () => {
    expect(stubReply(null, 5)).toContain("Thank you for your review.");
  });

  it("apologises for a low rating and not for a high one", () => {
    expect(stubReply("Daniel Brooks", 2)).toContain("sorry");
    expect(stubReply("Priya Nair", 4)).not.toContain("sorry");
  });
});
