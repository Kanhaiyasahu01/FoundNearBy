import type { ActionStatus } from "@/generated/prisma/enums";
import { assertTransition, canTransition, isOwnerDecidable } from "@/server/actions/status";

const ALL: ActionStatus[] = [
  "AWAITING_APPROVAL",
  "APPROVED",
  "RUNNING",
  "SUBMITTED",
  "VERIFIED",
  "FAILED",
  "DISMISSED",
];

describe("action status machine", () => {
  it("only lets work start after the owner approved it", () => {
    expect(canTransition("AWAITING_APPROVAL", "RUNNING")).toBe(false);
    expect(canTransition("AWAITING_APPROVAL", "SUBMITTED")).toBe(false);
    expect(canTransition("AWAITING_APPROVAL", "APPROVED")).toBe(true);
    expect(canTransition("APPROVED", "RUNNING")).toBe(true);
  });

  it("never reaches VERIFIED without being SUBMITTED first", () => {
    const into = ALL.filter((from) => canTransition(from, "VERIFIED"));
    expect(into).toEqual(["SUBMITTED"]);
  });

  it("treats DISMISSED as final", () => {
    for (const to of ALL) {
      expect(canTransition("DISMISSED", to)).toBe(false);
    }
  });

  it("allows owner revise from SUBMITTED/VERIFIED back to APPROVED", () => {
    expect(canTransition("SUBMITTED", "APPROVED")).toBe(true);
    expect(canTransition("VERIFIED", "APPROVED")).toBe(true);
    expect(canTransition("SUBMITTED", "DISMISSED")).toBe(true);
    expect(canTransition("VERIFIED", "DISMISSED")).toBe(true);
  });

  it("lets a change replaced by a newer approval be dropped before anything was sent", () => {
    expect(canTransition("RUNNING", "DISMISSED")).toBe(true);
  });

  it("lets a transient failure go back for a retry, and a failed action be retried by the owner", () => {
    expect(canTransition("RUNNING", "APPROVED")).toBe(true);
    expect(canTransition("FAILED", "APPROVED")).toBe(true);
  });

  it("throws on an illegal jump and only lets the owner decide while awaiting approval", () => {
    expect(() => assertTransition("DISMISSED", "APPROVED")).toThrow("Illegal action transition");
    expect(() => assertTransition("APPROVED", "RUNNING")).not.toThrow();
    expect(ALL.filter(isOwnerDecidable)).toEqual(["AWAITING_APPROVAL"]);
  });
});
