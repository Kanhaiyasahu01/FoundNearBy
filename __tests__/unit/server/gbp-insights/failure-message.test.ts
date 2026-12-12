import { performanceFailureMessage } from "@/server/gbp-insights/access";
import {
  GbpApiError,
  GbpAuthError,
  GbpNotConnectedError,
} from "@/server/channels/gbp/errors";

describe("performanceFailureMessage", () => {
  it("maps auth denials to reconnect copy", () => {
    expect(performanceFailureMessage(new GbpAuthError("denied"))).toMatch(
      /Reconnect Google/i
    );
  });

  it("maps other GBP errors to a calm retry message", () => {
    expect(performanceFailureMessage(new GbpApiError("busy", 503))).toMatch(
      /Try again/i
    );
    expect(
      performanceFailureMessage(new GbpNotConnectedError("missing"))
    ).toMatch(/Try again/i);
  });

  it("never echoes unknown raw messages", () => {
    expect(performanceFailureMessage(new Error("secret sql"))).not.toMatch(
      /secret sql/
    );
  });
});
