import {
  computeMomentum,
  diffCompetitorSnapshots,
  fastestGrowing,
  type CompetitorSnapshot,
  type CompetitorSnapshotRow,
  type Momentum,
  type ProfileSnapshot,
} from "@/server/local-intel/core/snapshots";

const DAY = 86_400_000;
const NOW = new Date("2026-12-01T00:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

function row(placeId: string, overrides: Partial<CompetitorSnapshotRow> = {}): CompetitorSnapshotRow {
  return { placeId, appearances: 10, averageRank: 3, bestRank: 1, beatsSubjectAt: 5, rating: 4.5, reviewCount: 100, ...overrides };
}

function snap(rows: CompetitorSnapshotRow[], dataSource: CompetitorSnapshot["dataSource"] = "live", when = NOW): CompetitorSnapshot {
  return { dataSource, capturedAt: when, rows };
}

describe("diffCompetitorSnapshots", () => {
  it("treats a first snapshot as a baseline, not as brand-new competitors", () => {
    const diff = diffCompetitorSnapshots(snap([row("A"), row("B", { beatsSubjectAt: 9 })]), null);
    expect(diff).toMatchObject({ comparable: false, reason: "no_previous" });
    expect(diff.changes.every((c) => c.status === "baseline" && c.reviewsAdded === null)).toBe(true);
    expect(diff.changes.map((c) => c.placeId)).toEqual(["B", "A"]);
  });

  it("never compares sandbox rows with live rows", () => {
    const diff = diffCompetitorSnapshots(snap([row("A")], "live"), snap([row("A")], "sandbox", daysAgo(30)));
    expect(diff).toMatchObject({ comparable: false, reason: "different_data_source" });
    expect(diff.changes[0].status).toBe("baseline");
  });

  it("reports movement for businesses in both snapshots", () => {
    const previous = snap([row("A", { averageRank: 4, beatsSubjectAt: 3, reviewCount: 100, rating: 4.4 })], "live", daysAgo(30));
    const current = snap([row("A", { averageRank: 2.5, beatsSubjectAt: 7, reviewCount: 112, rating: 4.6 })]);
    const [change] = diffCompetitorSnapshots(current, previous).changes;
    expect(change).toMatchObject({
      status: "continuing",
      rankChange: 1.5, // positive means it moved up
      beatsSubjectChange: 4,
      reviewsAdded: 12,
      ratingChange: 0.2,
    });
  });

  it("leaves reviews and rating as unknown when either side is unknown, never zero", () => {
    const previous = snap([row("A", { reviewCount: null, rating: null })], "live", daysAgo(30));
    const current = snap([row("A", { reviewCount: 50, rating: 4.1 })]);
    const [change] = diffCompetitorSnapshots(current, previous).changes;
    expect(change.reviewsAdded).toBeNull();
    expect(change.ratingChange).toBeNull();
  });

  it("marks businesses that appeared or disappeared, with unknown deltas", () => {
    const previous = snap([row("A"), row("gone", { beatsSubjectAt: 2 })], "live", daysAgo(30));
    const current = snap([row("A"), row("fresh", { beatsSubjectAt: 8 })]);
    const diff = diffCompetitorSnapshots(current, previous);
    expect(diff.comparable).toBe(true);
    expect(Object.fromEntries(diff.changes.map((c) => [c.placeId, c.status]))).toEqual({
      A: "continuing",
      fresh: "new",
      gone: "dropped",
    });
    const fresh = diff.changes.find((c) => c.placeId === "fresh");
    expect(fresh).toMatchObject({ reviewsAdded: null, rankChange: null, previous: null });
    expect(diff.changes[diff.changes.length - 1].placeId).toBe("gone");
  });
});

function profile(overrides: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  return {
    placeId: "A",
    dataSource: "live",
    capturedAt: NOW,
    reviewCount: 112,
    totalPhotos: 60,
    rating: 4.6,
    lastPostAt: daysAgo(4),
    ...overrides,
  };
}

describe("computeMomentum", () => {
  it("needs a second snapshot when there is no history", () => {
    const m = computeMomentum(profile(), []);
    expect(m).toMatchObject({ status: "needs_second_snapshot", reviewsAdded: null, photosAdded: null, spanDays: null });
  });

  it("reports growth against a snapshot about 30 days old", () => {
    const m = computeMomentum(profile(), [profile({ capturedAt: daysAgo(30), reviewCount: 100, totalPhotos: 50, rating: 4.4 })]);
    expect(m).toMatchObject({
      status: "ready",
      spanDays: 30,
      reviewsAdded: 12,
      photosAdded: 10,
      ratingChange: 0.2,
      reviewsPerWindow: 12,
      photosPerWindow: 10,
      daysSinceLastPost: 4,
    });
  });

  it("scales a span near 30 days to the window so profiles compare fairly", () => {
    const m = computeMomentum(profile(), [profile({ capturedAt: daysAgo(27), reviewCount: 100, totalPhotos: 60 })]);
    expect(m.status).toBe("ready");
    expect(m.reviewsAdded).toBe(12);
    expect(m.reviewsPerWindow).toBe(13.3);
  });

  it("picks the snapshot closest to the window", () => {
    const m = computeMomentum(profile(), [
      profile({ capturedAt: daysAgo(7), reviewCount: 110 }),
      profile({ capturedAt: daysAgo(31), reviewCount: 100 }),
      profile({ capturedAt: daysAgo(90), reviewCount: 40 }),
    ]);
    expect(m).toMatchObject({ spanDays: 31, reviewsAdded: 12 });
  });

  it("refuses to call another span 'the last 30 days'", () => {
    const tooRecent = computeMomentum(profile(), [profile({ capturedAt: daysAgo(5), reviewCount: 110 })]);
    expect(tooRecent).toMatchObject({ status: "no_baseline_in_window", spanDays: 5, reviewsAdded: null });
    const tooOld = computeMomentum(profile(), [profile({ capturedAt: daysAgo(80), reviewCount: 10 })]);
    expect(tooOld).toMatchObject({ status: "no_baseline_in_window", spanDays: 80, reviewsPerWindow: null });
  });

  it("accepts a custom window and tolerance", () => {
    const m = computeMomentum(profile(), [profile({ capturedAt: daysAgo(7), reviewCount: 110 })], { windowDays: 7, toleranceDays: 1 });
    expect(m).toMatchObject({ status: "ready", reviewsAdded: 2, reviewsPerWindow: 2 });
  });

  it("ignores history from another data source or another business", () => {
    const m = computeMomentum(profile(), [
      profile({ capturedAt: daysAgo(30), dataSource: "sandbox" }),
      profile({ capturedAt: daysAgo(30), placeId: "other" }),
    ]);
    expect(m.status).toBe("needs_second_snapshot");
  });

  it("ignores snapshots that are not earlier than the current one", () => {
    const m = computeMomentum(profile(), [profile({ capturedAt: NOW }), profile({ capturedAt: new Date(NOW.getTime() + DAY) })]);
    expect(m.status).toBe("needs_second_snapshot");
  });

  it("keeps unknown counts unknown", () => {
    const m = computeMomentum(profile({ reviewCount: null }), [profile({ capturedAt: daysAgo(30), totalPhotos: null })]);
    expect(m).toMatchObject({ status: "ready", reviewsAdded: null, reviewsPerWindow: null, photosAdded: null, photosPerWindow: null });
  });

  it("leaves days since last post unknown when there is no post date", () => {
    expect(computeMomentum(profile({ lastPostAt: null }), []).daysSinceLastPost).toBeNull();
  });
});

describe("fastestGrowing", () => {
  const m = (placeId: string, overrides: Partial<Momentum> = {}): Momentum => ({
    placeId,
    status: "ready",
    spanDays: 30,
    reviewsAdded: 0,
    photosAdded: 0,
    ratingChange: 0,
    reviewsPerWindow: 0,
    photosPerWindow: 0,
    daysSinceLastPost: 1,
    ...overrides,
  });

  it("picks the profile gaining reviews fastest", () => {
    expect(fastestGrowing([m("a", { reviewsPerWindow: 5 }), m("b", { reviewsPerWindow: 12 })])).toBe("b");
  });

  it("breaks ties by photo growth, then by place id", () => {
    expect(fastestGrowing([m("a", { reviewsPerWindow: 5, photosPerWindow: 1 }), m("b", { reviewsPerWindow: 5, photosPerWindow: 4 })])).toBe("b");
    expect(fastestGrowing([m("z", { reviewsPerWindow: 5 }), m("a", { reviewsPerWindow: 5 })])).toBe("a");
  });

  it("skips profiles that are not ready or have unknown growth, and returns null when none qualify", () => {
    expect(fastestGrowing([m("a", { status: "needs_second_snapshot", reviewsPerWindow: null }), m("b", { reviewsPerWindow: null })])).toBeNull();
    expect(fastestGrowing([])).toBeNull();
  });
});
