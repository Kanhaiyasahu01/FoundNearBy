import type { GbpCategorySet } from "@/server/channels/gbp/types";
import {
  canRestoreChange,
  planCategoryRestore,
  planServiceRestore,
} from "@/server/guard/restore-rules";
import { buildSnapshot, parseSnapshot, type CategoriesData } from "@/server/guard/snapshot";

const cat = (id: string) => ({ id: `categories/gcid:${id}`, name: id });
const data = (primary: string | null, extra: string[]): CategoriesData => ({
  primary: primary ? cat(primary) : null,
  additional: extra.map(cat),
});
const googleSet = (primary: string, extra: string[]): GbpCategorySet => ({
  primary: { id: `categories/gcid:${primary}`, displayName: primary },
  additional: extra.map((id) => ({ id: `categories/gcid:${id}`, displayName: id })),
});

describe("planCategoryRestore", () => {
  it("puts back what the change removed and keeps later edits", () => {
    const plan = planCategoryRestore(data("a", ["b"]), data("a", []), googleSet("a", ["c"]));
    expect(plan.ok && plan.value.additional.map((c) => c.name)).toEqual(["c", "b"]);
    expect(plan.ok && plan.putBack).toEqual(["b"]);
  });

  it("takes off what the change added, if it is still there", () => {
    const plan = planCategoryRestore(data("a", []), data("a", ["b"]), googleSet("a", ["b", "c"]));
    expect(plan.ok && plan.value.additional.map((c) => c.name)).toEqual(["c"]);
    expect(plan.ok && plan.remove).toEqual(["b"]);
  });

  it("does both for a swap, and reports both for the confirm screen", () => {
    const plan = planCategoryRestore(data("a", ["b"]), data("a", ["c"]), googleSet("a", ["c"]));
    expect(plan.ok && plan.putBack).toEqual(["b"]);
    expect(plan.ok && plan.remove).toEqual(["c"]);
  });

  it("takes the main category from Google now, never from the old value", () => {
    const plan = planCategoryRestore(data("a", ["b"]), data("a", []), googleSet("z", []));
    expect(plan.ok && plan.value.primary.name).toBe("z");
  });

  it("refuses a main-category change, an already-restored change, and going over nine", () => {
    expect(planCategoryRestore(data("a", []), data("x", []), googleSet("x", []))).toEqual({
      ok: false,
      error: expect.stringContaining("main category"),
    });
    expect(planCategoryRestore(data("a", ["b"]), data("a", []), googleSet("a", ["b"]))).toEqual({
      ok: false,
      error: expect.stringContaining("already back"),
    });
    const nine = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"];
    expect(planCategoryRestore(data("a", ["b"]), data("a", []), googleSet("a", nine))).toEqual({
      ok: false,
      error: expect.stringContaining("9 extra"),
    });
  });

  it("does not re-add a category that is now the main one", () => {
    const plan = planCategoryRestore(data("a", ["b"]), data("a", []), googleSet("b", []));
    expect(plan).toEqual({ ok: false, error: expect.stringContaining("already back") });
  });
});

describe("planServiceRestore", () => {
  it("adds the removed names the profile lacks, ignoring case and spacing", () => {
    const plan = planServiceRestore(["Haircut", "Hair  spa", "Facial"], ["Haircut"], ["hair SPA"]);
    expect(plan).toEqual({ ok: true, add: ["Facial"], alreadyInProfile: 1, skipped: 0 });
  });

  it("leaves out names the profile form would refuse and stops at its 30 limit", () => {
    const long = "x".repeat(81);
    expect(planServiceRestore([long, "Facial"], [], [])).toEqual({
      ok: true,
      add: ["Facial"],
      alreadyInProfile: 0,
      skipped: 1,
    });
    const profile = Array.from({ length: 29 }, (_, i) => `S${i}`);
    expect(planServiceRestore(["A", "B"], [], profile)).toEqual({
      ok: true,
      add: ["A"],
      alreadyInProfile: 0,
      skipped: 1,
    });
  });

  it("refuses when the change removed nothing", () => {
    expect(planServiceRestore(["Haircut"], ["Haircut", "Facial"], [])).toEqual({
      ok: false,
      error: expect.stringContaining("did not remove"),
    });
  });
});

describe("canRestoreChange and old snapshots", () => {
  it("offers a restore only for outside categories or services changes recorded with their values", () => {
    const base = { source: "OUTSIDE", beforeData: data("a", []), afterData: data("a", ["b"]) };
    expect(canRestoreChange({ field: "categories", ...base })).toBe(true);
    expect(canRestoreChange({ field: "categories", ...base, source: "FOUNDNEARBY" })).toBe(false);
    expect(canRestoreChange({ field: "categories", ...base, beforeData: null })).toBe(false);
    expect(canRestoreChange({ field: "services", source: "OUTSIDE", beforeData: ["A"], afterData: [] })).toBe(true);
    expect(canRestoreChange({ field: "services", source: "OUTSIDE", beforeData: null, afterData: null })).toBe(false);
    expect(canRestoreChange({ field: "phone", ...base })).toBe(false);
  });

  it("a snapshot stored before structured values existed still parses, so the guard keeps its baseline", () => {
    const old = {
      title: { key: "t", display: "T" },
      address: { key: null, display: null },
      phone: { key: null, display: null },
      website: { key: null, display: null },
      description: { key: null, display: null },
      hours: { key: null, display: null },
      categories: { key: "a|b", display: "Main: a; Also: b" },
      services: { key: "haircut", display: "Haircut" },
    };
    expect(parseSnapshot(old)).toEqual(old);
  });

  it("a new snapshot keeps the structured categories and services", () => {
    const snapshot = buildSnapshot({
      title: "Salon",
      address: null,
      primaryPhone: null,
      websiteUri: null,
      description: null,
      regularHours: null,
      categories: googleSet("hair_salon", ["beauty_salon"]),
      serviceNames: ["Haircut", "Hair spa"],
    } as unknown as Parameters<typeof buildSnapshot>[0]);
    expect(snapshot.categories.data).toEqual({
      primary: { id: "categories/gcid:hair_salon", name: "hair_salon" },
      additional: [{ id: "categories/gcid:beauty_salon", name: "beauty_salon" }],
    });
    expect(snapshot.services.data).toEqual(["Haircut", "Hair spa"]);
    expect(parseSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
  });
});
