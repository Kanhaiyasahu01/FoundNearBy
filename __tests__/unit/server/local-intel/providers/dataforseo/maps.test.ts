import { buildGrid } from "@/server/local-intel/core/geo";
import { LocalIntelCoreError } from "@/server/local-intel/core/errors";
import { summarizePoints } from "@/server/local-intel/core/rank-metrics";
import { scorePoint } from "@/server/local-intel/core/score-point";
import { LocalIntelAccountError } from "@/server/local-intel/ports/errors";
import type { SubmitOutcome } from "@/server/local-intel/ports/local-data-provider";
import type { HttpRequest, HttpResponse } from "@/server/local-intel/ports/transport";
import {
  envelope,
  json,
  mapsItem,
  mapsReplica,
  mapsTaskGet,
  scriptedTransport,
  task,
} from "@tests/helpers/local-intel-fake/dataforseo-replica";
import { MARKET_IN, MARKET_US } from "@tests/helpers/local-intel-fake/fixtures";
import { manyRequests, mapsRequest, providerOn } from "@tests/helpers/local-intel-fake/provider";

const statusOf = (outcomes: readonly SubmitOutcome[]) => outcomes.map((o) => o.status);

/** A scripted step that accepts every task of the batch it is sent, at $0.06 for the batch. */
const acceptEverything = (request: HttpRequest): HttpResponse => ({
  status: 200,
  bodyText: JSON.stringify({
    status_code: 20000,
    cost: 0.06,
    tasks: (JSON.parse(request.body ?? "[]") as { tag: string }[]).map((t, i) => ({
      id: `t${i}`,
      status_code: 20100,
      data: { tag: t.tag },
    })),
  }),
});

describe("submitMapsRank: what is sent", () => {
  it("sends the recorded scan facts, the tag, and the language it was given", async () => {
    const replica = mapsReplica();
    await providerOn(replica.transport).submitMapsRank([mapsRequest("run1:pharmacy:0:0")]);
    const [call] = replica.calls;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://sandbox.dataforseo.com/v3/serp/google/maps/task_post");
    expect(JSON.parse(call.body ?? "[]")).toEqual([
      {
        keyword: "pharmacy",
        location_coordinate: "40.7128000,-74.0060000,13z",
        language_code: "en",
        device: "mobile",
        depth: 20,
        search_this_area: false,
        tag: "run1:pharmacy:0:0",
      },
    ]);
  });

  it("works the same for India, with its own language and no default country", async () => {
    const replica = mapsReplica();
    await providerOn(replica.transport).submitMapsRank([
      mapsRequest("in1", { point: MARKET_IN.center, languageCode: "hi", keyword: "dawai ki dukan" }),
    ]);
    const body = JSON.parse(replica.calls[0].body ?? "[]") as Record<string, unknown>[];
    expect(body[0]).toMatchObject({ location_coordinate: "28.6139000,77.2090000,13z", language_code: "hi", keyword: "dawai ki dukan" });
  });

  it("does nothing, and calls nothing, for an empty batch", async () => {
    const replica = mapsReplica();
    const result = await providerOn(replica.transport).submitMapsRank([]);
    expect(result).toEqual({ outcomes: [], reportedCostMicroUsd: 0, haltedByAccountError: false });
    expect(replica.calls).toHaveLength(0);
  });
});

describe("submitMapsRank: input is checked before anything is sent", () => {
  it.each([
    ["a duplicate key", [mapsRequest("a"), mapsRequest("a")]],
    ["an empty key", [mapsRequest("")]],
    ["a key longer than the vendor allows", [mapsRequest("x".repeat(256))]],
    ["no subjectRef", [mapsRequest("a", { subjectRef: " " })]],
    ["no keyword", [mapsRequest("a", { keyword: "" })]],
    ["no language", [mapsRequest("a", { languageCode: "" })]],
    ["a non-finite coordinate", [mapsRequest("a", { point: { lat: Number.NaN, lng: 0 } })]],
  ])("refuses %s", async (_name, requests) => {
    const replica = mapsReplica();
    await expect(providerOn(replica.transport).submitMapsRank(requests)).rejects.toBeInstanceOf(LocalIntelCoreError);
    expect(replica.calls).toHaveLength(0);
  });

  it("accepts a key exactly at the limit", async () => {
    const replica = mapsReplica();
    const result = await providerOn(replica.transport).submitMapsRank([mapsRequest("x".repeat(255))]);
    expect(statusOf(result.outcomes)).toEqual(["accepted"]);
  });
});

describe("submitMapsRank: batches and money", () => {
  it("splits 250 requests into batches of 100, 100 and 50, keeps every reference and adds up the reported cost", async () => {
    const replica = mapsReplica();
    const result = await providerOn(replica.transport).submitMapsRank(manyRequests(250));
    expect(replica.calls.map((c) => (JSON.parse(c.body ?? "[]") as unknown[]).length)).toEqual([100, 100, 50]);
    expect(result.outcomes).toHaveLength(250);
    expect(result.outcomes.every((o) => o.status === "accepted")).toBe(true);
    expect(new Set(result.outcomes.map((o) => (o.status === "accepted" ? o.taskRef : ""))).size).toBe(250);
    expect(result.reportedCostMicroUsd).toBe(250 * 600);
    expect(result.haltedByAccountError).toBe(false);
  });

  it("returns outcomes in request order", async () => {
    const result = await providerOn(mapsReplica().transport).submitMapsRank(manyRequests(5));
    expect(result.outcomes.map((o) => o.correlationKey)).toEqual(["k1", "k2", "k3", "k4", "k5"]);
  });

  it("reports the cost as whole micro-dollars, rounding up", async () => {
    const replica = mapsReplica({ pricePerTask: 0.0006 });
    const result = await providerOn(replica.transport).submitMapsRank(manyRequests(3));
    expect(result.reportedCostMicroUsd).toBe(1_800);
    const sandbox = await providerOn(scriptedTransport(envelope([task()], { cost: 0 })).transport).submitMapsRank([mapsRequest("k1")]);
    expect(sandbox.reportedCostMicroUsd).toBe(0);
  });
});

describe("submitMapsRank: matching answers to requests", () => {
  it("matches by the echoed tag, not by position (the answer can come back reordered)", async () => {
    const reordered = envelope([
      task({ id: "task-b", data: { tag: "k2" } }),
      task({ id: "task-a", data: { tag: "k1" } }),
    ]);
    const result = await providerOn(scriptedTransport(reordered).transport).submitMapsRank([mapsRequest("k1"), mapsRequest("k2")]);
    expect(result.outcomes).toEqual([
      { correlationKey: "k1", status: "accepted", taskRef: "task-a" },
      { correlationKey: "k2", status: "accepted", taskRef: "task-b" },
    ]);
  });

  it("falls back to position only when no task carries a tag and the counts agree (the sandbox may not echo it)", async () => {
    const replica = mapsReplica({ echoTag: false });
    const result = await providerOn(replica.transport).submitMapsRank(manyRequests(3));
    expect(statusOf(result.outcomes)).toEqual(["accepted", "accepted", "accepted"]);
  });

  it.each([
    ["fewer tasks than requests and no tags", envelope([task({ data: null })])],
    ["a mix of tagged and untagged tasks", envelope([task({ data: { tag: "k1" } }), task({ id: "t2", data: null })])],
    ["a tag we never sent", envelope([task({ data: { tag: "k1" } }), task({ id: "t2", data: { tag: "zzz" } })])],
    ["the same tag twice", envelope([task({ data: { tag: "k1" } }), task({ id: "t2", data: { tag: "k1" } })])],
  ])("marks every request unknown, not guessed, for %s", async (_name, answer) => {
    const result = await providerOn(scriptedTransport(answer).transport).submitMapsRank([mapsRequest("k1"), mapsRequest("k2")]);
    expect(statusOf(result.outcomes)).toEqual(["unknown", "unknown"]);
  });

  it("marks only the request with no task unknown when tags are echoed but one is missing", async () => {
    const answer = envelope([task({ id: "task-a", data: { tag: "k1" } })]);
    const result = await providerOn(scriptedTransport(answer).transport).submitMapsRank([mapsRequest("k1"), mapsRequest("k2")]);
    expect(statusOf(result.outcomes)).toEqual(["accepted", "unknown"]);
  });

  it("still counts the cost when the answer could not be matched", async () => {
    const result = await providerOn(scriptedTransport(envelope([], { cost: 0.0012 })).transport).submitMapsRank([mapsRequest("k1"), mapsRequest("k2")]);
    expect(result.reportedCostMicroUsd).toBe(1_200);
  });

  it("keeps the accepted ones and explains the others when a batch is partly accepted", async () => {
    const answer = envelope([
      task({ id: "task-1", data: { tag: "k1" } }),
      task({ id: "task-2", data: { tag: "k2" }, status_code: 40501, status_message: "Invalid Field: location_coordinate" }),
      task({ id: "task-3", data: { tag: "k3" }, status_code: 40202, status_message: "Rate limit" }),
      task({ id: "task-4", data: { tag: "k4" } }),
    ]);
    const result = await providerOn(scriptedTransport(answer).transport).submitMapsRank(manyRequests(4));
    expect(statusOf(result.outcomes)).toEqual(["accepted", "rejected", "not_submitted", "accepted"]);
    expect(result.outcomes[1]).toMatchObject({ reason: expect.stringContaining("40501") });
  });

  it("treats a created task with no usable reference as unknown, never as accepted", async () => {
    const answer = envelope([task({ id: "../evil", data: { tag: "k1" } })]);
    const result = await providerOn(scriptedTransport(answer).transport).submitMapsRank([mapsRequest("k1")]);
    expect(statusOf(result.outcomes)).toEqual(["unknown"]);
  });
});

describe("submitMapsRank: failures are never retried and never lose earlier work", () => {
  it("marks the failing batch unknown, keeps the earlier batch's references, and sends exactly two posts", async () => {
    // Batch one is accepted in full; batch two hits a network failure.
    const transport = scriptedTransport(acceptEverything, new Error("timeout"));
    const result = await providerOn(transport.transport).submitMapsRank(manyRequests(150));
    expect(transport.calls).toHaveLength(2);
    expect(statusOf(result.outcomes.slice(0, 100)).every((s) => s === "accepted")).toBe(true);
    expect(statusOf(result.outcomes.slice(100)).every((s) => s === "unknown")).toBe(true);
    expect(result.reportedCostMicroUsd).toBe(60_000);
  });

  it("keeps the earlier batch's references when a later batch is refused outright (a top-level API error)", async () => {
    const transport = scriptedTransport(acceptEverything, json({ status_code: 40501, status_message: "Invalid Field" }));
    const result = await providerOn(transport.transport).submitMapsRank(manyRequests(150));
    expect(transport.calls).toHaveLength(2);
    expect(result.outcomes).toHaveLength(150);
    expect(statusOf(result.outcomes.slice(0, 100)).every((s) => s === "accepted")).toBe(true);
    expect(statusOf(result.outcomes.slice(100)).every((s) => s === "rejected")).toBe(true);
    expect(result.reportedCostMicroUsd).toBe(60_000);
  });

  it("marks a rate-limited batch not_submitted (nothing was bought) and does not retry it", async () => {
    const transport = scriptedTransport(json({}, 429));
    const result = await providerOn(transport.transport).submitMapsRank(manyRequests(2));
    expect(statusOf(result.outcomes)).toEqual(["not_submitted", "not_submitted"]);
    expect(transport.calls).toHaveLength(1);
  });

  it("marks an unreadable answer unknown", async () => {
    const result = await providerOn(scriptedTransport({ status: 200, bodyText: "nope" }).transport).submitMapsRank([mapsRequest("k1")]);
    expect(statusOf(result.outcomes)).toEqual(["unknown"]);
  });

  it("throws, buying nothing, when the account is the problem on the very first batch", async () => {
    const transport = scriptedTransport(json({}, 401));
    await expect(providerOn(transport.transport).submitMapsRank(manyRequests(250))).rejects.toBeInstanceOf(LocalIntelAccountError);
    expect(transport.calls).toHaveLength(1);
  });

  it("stops the run, and says so, when the account fails after the first batch", async () => {
    const transport = scriptedTransport(acceptEverything, json({ status_code: 40200, status_message: "Payment Required" }));
    const result = await providerOn(transport.transport).submitMapsRank(manyRequests(250));
    expect(transport.calls).toHaveLength(2); // the third batch is never attempted
    expect(result.haltedByAccountError).toBe(true);
    expect(statusOf(result.outcomes.slice(0, 100)).every((s) => s === "accepted")).toBe(true);
    expect(statusOf(result.outcomes.slice(100)).every((s) => s === "not_submitted")).toBe(true);
  });
});

describe("collectMapsRank", () => {
  it("keeps only real Maps results, in order, as domain items", async () => {
    const answer = mapsTaskGet([
      mapsItem(1, "p1"),
      { type: "paid", rank_group: 1, title: "An ad", place_id: "ad-1" },
      mapsItem(2, "p2", { rating: { value: 4.1, votes_count: 33 }, category: "Chemist", additional_categories: null }),
      mapsItem(3, null),
    ]);
    const result = await providerOn(scriptedTransport(answer).transport).collectMapsRank("task-1");
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.items.map((i) => [i.position, i.placeId])).toEqual([[1, "p1"], [2, "p2"], [3, null]]);
    expect(result.items[1]).toMatchObject({ rating: 4.1, reviewCount: 33, category: "Chemist", additionalCategories: [] });
    expect(result.items[0]).toMatchObject({ title: "Biz p1", address: "1 Main St", additionalCategories: ["Health"] });
  });

  it("turns a missing position into 0 so scoring counts it as invalid instead of hiding it", async () => {
    const result = await providerOn(scriptedTransport(mapsTaskGet([mapsItem(null, "p1")])).transport).collectMapsRank("task-1");
    expect(result.status === "ready" && result.items[0].position).toBe(0);
  });

  it.each([40601, 40602])("says not_ready, not an error, for status %s", async (code) => {
    const answer = envelope([{ id: "task-1", status_code: code, status_message: "queued" }]);
    expect(await providerOn(scriptedTransport(answer).transport).collectMapsRank("task-1")).toEqual({ status: "not_ready" });
  });

  it("reports a failed task with its reason", async () => {
    const answer = envelope([{ id: "task-1", status_code: 40501, status_message: "Invalid field" }]);
    const result = await providerOn(scriptedTransport(answer).transport).collectMapsRank("task-1");
    expect(result).toEqual({ status: "failed", reason: "40501 Invalid field" });
  });

  it("returns an empty list, not an error, for a finished task with no results", async () => {
    const result = await providerOn(scriptedTransport(mapsTaskGet([])).transport).collectMapsRank("task-1");
    expect(result).toMatchObject({ status: "ready", items: [] });
  });

  it("refuses a reference that could escape the path, with no request made", async () => {
    const transport = scriptedTransport();
    await expect(providerOn(transport.transport).collectMapsRank("../../v3/appendix/user_data")).rejects.toBeInstanceOf(LocalIntelCoreError);
    expect(transport.calls).toHaveLength(0);
  });

  it("raises a response error when the answer has no task or an item has the wrong shape", async () => {
    await expect(providerOn(scriptedTransport(envelope([])).transport).collectMapsRank("t")).rejects.toThrow();
    await expect(
      providerOn(scriptedTransport(mapsTaskGet([{ type: 5 }])).transport).collectMapsRank("t"),
    ).rejects.toThrow();
  });

  it("uses the Maps task_get path with the reference at the end", async () => {
    const transport = scriptedTransport(mapsTaskGet([]));
    await providerOn(transport.transport).collectMapsRank("abc-123");
    expect(transport.calls[0]).toMatchObject({ method: "GET", url: "https://sandbox.dataforseo.com/v3/serp/google/maps/task_get/advanced/abc-123" });
  });
});

describe("a whole scan through the adapter and the core, in two markets", () => {
  it.each([MARKET_IN, MARKET_US])("scores a 3 x 3 grid in $country", async (market) => {
    const grid = buildGrid({ center: market.center, size: 3, radiusM: 2_000 });
    const requests = grid.map((p) => mapsRequest(`run:pharmacy:${p.row}:${p.col}`, { point: p }));
    const itemsByKey: Record<string, Record<string, unknown>[]> = {};
    grid.forEach((p, i) => {
      const key = `run:pharmacy:${p.row}:${p.col}`;
      // The subject ranks 1 at the centre, 2 at the corners' neighbours, and is absent at the first point.
      itemsByKey[key] = i === 0 ? [mapsItem(1, "rival")] : i === 4 ? [mapsItem(1, market.subjectPlaceId), mapsItem(2, "rival")] : [mapsItem(1, "rival"), mapsItem(2, market.subjectPlaceId)];
    });
    const provider = providerOn(mapsReplica({ itemsByKey }).transport);

    const submitted = await provider.submitMapsRank(requests);
    const points = [];
    for (const outcome of submitted.outcomes) {
      if (outcome.status !== "accepted") throw new Error("test setup: all points should be accepted");
      const collected = await provider.collectMapsRank(outcome.taskRef);
      if (collected.status !== "ready") throw new Error("test setup: all results should be ready");
      points.push(scorePoint(collected.items, market.subjectPlaceId).outcome);
    }
    const summary = summarizePoints(points);
    expect(summary).toMatchObject({ total: 9, scored: 9, complete: true });
    // 1 centre point at rank 1, 7 points at rank 2, 1 point not found (counts as 21): (1 + 14 + 21) / 9 = 4.
    expect(summary.averageRank).toBe(4);
    expect(summary.foundShare).toBe(0.89);
    expect(summary.topShare).toBe(0.89);
  });
});
