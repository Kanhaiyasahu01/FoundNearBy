import { GOOGLE_UPDATE_DELAY_MS } from "@/server/channels/gbp/timing";
import {
  canMarkDone,
  clockLabel,
  FIX_CHECK_MAX_AGE_MS,
  fixCheckState,
  fixCheckStates,
  staleFixChecks,
} from "@/server/optimization/fix-check-model";

const NOW = new Date("2026-11-26T10:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe("the Google delay", () => {
  it("is 10 minutes, the same value every read-back uses", () => {
    expect(GOOGLE_UPDATE_DELAY_MS).toBe(10 * 60 * 1000);
  });
});

describe("canMarkDone: only fixes the owner makes on Google", () => {
  it("accepts an external edit or description fix", () => {
    expect(canMarkDone({ external: true, fixKind: "edit_on_google" })).toBe(true);
    expect(canMarkDone({ external: true, fixKind: "write_description" })).toBe(true);
  });

  it("refuses in-app fixes, a waiting draft (no longer external) and verification", () => {
    expect(canMarkDone({ external: false, fixKind: "add_services" })).toBe(false);
    expect(canMarkDone({ external: false, fixKind: "write_description" })).toBe(false);
    expect(canMarkDone({ external: true, fixKind: "verify_on_google" })).toBe(false);
  });
});

describe("fixCheckState", () => {
  it("shows the button when nothing was asked", () => {
    expect(fixCheckState(null, null, NOW)).toEqual({ kind: "none" });
    expect(fixCheckState(undefined, NOW.toISOString(), NOW)).toEqual({ kind: "none" });
  });

  it("says 'checking' with the time until the re-check is due", () => {
    expect(fixCheckState({ checkAt: at(10) }, at(-60).toISOString(), NOW)).toEqual({
      kind: "checking",
      checkAt: at(10).toISOString(),
      due: false,
    });
  });

  it("says 'checking now' when it is due but no check has finished since", () => {
    // Asked at 09:50, due at 10:00, the last full check finished at 09:30.
    expect(fixCheckState({ checkAt: at(0) }, at(-30).toISOString(), at(1))).toEqual({
      kind: "checking",
      checkAt: at(0).toISOString(),
      due: true,
    });
    expect(fixCheckState({ checkAt: at(0) }, null, at(1))).toMatchObject({ kind: "checking", due: true });
  });

  it("says Google still shows it when a check finished after the due time and the fix is still open", () => {
    expect(fixCheckState({ checkAt: at(0) }, at(2).toISOString(), at(5))).toEqual({
      kind: "still_failing",
      checkedAt: at(2).toISOString(),
    });
    // A check that finished exactly at the due time counts.
    expect(fixCheckState({ checkAt: at(0) }, at(0).toISOString(), at(1)).kind).toBe("still_failing");
  });

  it("does not count a check that finished BEFORE the due time", () => {
    expect(fixCheckState({ checkAt: at(0) }, at(-1).toISOString(), at(5)).kind).toBe("checking");
  });

  it("ignores an unreadable scan time", () => {
    expect(fixCheckState({ checkAt: at(0) }, "not a date", at(5))).toMatchObject({ kind: "checking", due: true });
  });
});

describe("fixCheckStates", () => {
  it("gives one state per stored request and nothing for a fix with none", () => {
    const states = fixCheckStates([{ ruleId: "hours", checkAt: at(10) }, { ruleId: "phone", checkAt: at(-5) }], at(-1).toISOString(), NOW);
    expect(Object.keys(states).sort()).toEqual(["hours", "phone"]);
    // "hours" is due in 10 minutes; "phone" was due 5 minutes ago and a check finished since (1 minute ago).
    expect(states.hours.kind).toBe("checking");
    expect(states.phone.kind).toBe("still_failing");
    expect(states.website).toBeUndefined();
  });
});

describe("staleFixChecks: what to delete after a scan", () => {
  const rows = [
    { ruleId: "hours", requestedAt: at(-20) },
    { ruleId: "phone", requestedAt: at(-20) },
    { ruleId: "website", requestedAt: new Date(NOW.getTime() - FIX_CHECK_MAX_AGE_MS - 60_000) },
  ];

  it("drops requests whose fix no longer fails (it worked)", () => {
    expect(staleFixChecks(rows.slice(0, 2), new Set(["phone"]), NOW)).toEqual(["hours"]);
  });

  it("drops requests older than a day even when the fix still fails", () => {
    expect(staleFixChecks(rows, new Set(["hours", "phone", "website"]), NOW)).toEqual(["website"]);
  });

  it("keeps a recent request for a fix that still fails", () => {
    expect(staleFixChecks(rows.slice(0, 2), new Set(["hours", "phone"]), NOW)).toEqual([]);
  });
});

describe("clockLabel", () => {
  it("shows the time in India", () => {
    // 05:12 UTC is 10:42 in India.
    expect(clockLabel("2026-11-26T05:12:00.000Z")).toBe("10:42");
  });
});
