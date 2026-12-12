/**
 * @jest-environment node
 */
import { decideEnquirySpam } from "@/server/enquiries/spam-guard";

const okToken = { ok: true as const, issuedAt: 1 };

describe("decideEnquirySpam", () => {
  it("allows a clean submit under the hourly cap", () => {
    expect(
      decideEnquirySpam({
        honeypot: "",
        tokenCheck: okToken,
        createsInLastHour: 0,
      })
    ).toEqual({ allow: true });
  });

  it("blocks a filled honeypot", () => {
    expect(
      decideEnquirySpam({
        honeypot: "Acme Bot Co",
        tokenCheck: okToken,
        createsInLastHour: 0,
      })
    ).toEqual({ allow: false, reason: "honeypot" });
  });

  it("blocks a bad form token", () => {
    expect(
      decideEnquirySpam({
        honeypot: "",
        tokenCheck: { ok: false, reason: "stale" },
        createsInLastHour: 0,
      })
    ).toEqual({ allow: false, reason: "token" });
  });

  it("blocks when the hourly cap is reached", () => {
    expect(
      decideEnquirySpam({
        honeypot: "",
        tokenCheck: okToken,
        createsInLastHour: 30,
      })
    ).toEqual({ allow: false, reason: "hourly_cap" });
  });
});
