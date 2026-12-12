/**
 * Contract smoke run for the local-intel adapter against the real DataForSEO SANDBOX (free, sample data). It runs the same
 * flow the unit tests run against the offline replica: submit three map points through `getLocalDataProvider`, then
 * collect each, and print what the sandbox actually does, so assumptions made in the replica are checked against the real
 * thing (does it echo the correlation tag, does it return one task per request, do real results pass our schema).
 *
 * Safety:
 *  - Refuses to run unless `LOCAL_INTEL_DATAFORSEO_ENV=sandbox`. The factory also keeps paid calls off for the live host.
 *  - Does not read the account balance (that goes to the live host by design).
 *  - Prints statuses and shape facts only: no credentials, no response bodies.
 *
 * Opt-in, never part of `npm test`. Run: npm run local-intel:sandbox-contract
 */

import { getLocalDataProvider } from "../src/server/local-intel/factory";
import { buildGrid } from "../src/server/local-intel/core/geo";
import type { HttpTransport } from "../src/server/local-intel/ports/transport";

async function main() {
  if (process.env.LOCAL_INTEL_DATAFORSEO_ENV?.trim().toLowerCase() !== "sandbox") {
    console.log("Not run: set LOCAL_INTEL_DATAFORSEO_ENV=sandbox. This script only ever talks to the sandbox.");
    process.exitCode = 1;
    return;
  }

  // Wrap the real transport only to learn whether tags came back and how many tasks were returned. Nothing is printed raw.
  const seen = { tasks: 0, tagsEchoed: 0, tagValuesMatch: 0 };
  const sent: string[] = [];
  const realFetch = globalThis.fetch.bind(globalThis);
  const observing: HttpTransport = async (request) => {
    if (!request.url.startsWith("https://sandbox.dataforseo.com/")) {
      throw new Error("Refused: the sandbox contract run only talks to the sandbox host");
    }
    const response = await realFetch(request.url, {
      method: request.method,
      headers: { ...request.headers },
      body: request.body,
      cache: "no-store",
      signal: AbortSignal.timeout(request.timeoutMs),
    });
    const bodyText = await response.text();
    if (request.method === "POST" && request.url.endsWith("/task_post")) {
      try {
        const parsed = JSON.parse(bodyText) as { tasks?: { data?: { tag?: string } }[] };
        for (const t of parsed.tasks ?? []) {
          seen.tasks++;
          if (typeof t.data?.tag === "string") {
            seen.tagsEchoed++;
            if (sent.includes(t.data.tag)) seen.tagValuesMatch++;
          }
        }
      } catch {
        // The adapter reports an unreadable answer itself.
      }
    }
    return { status: response.status, bodyText };
  };

  const provider = getLocalDataProvider(process.env, { transport: observing });
  if (provider === null) {
    console.log("FAIL  the factory returned no provider (check LOCAL_INTEL_PROVIDER and the DataForSEO login, password and environment)");
    process.exitCode = 1;
    return;
  }
  console.log(`provider ${provider.id}, sandbox ${provider.isSandbox}, mapsRank ${provider.capabilities().mapsRank}`);

  const grid = buildGrid({ center: { lat: 40.7128, lng: -74.006 }, size: 3, radiusM: 2_000 }).slice(0, 3);
  const requests = grid.map((point, i) => ({
    subjectRef: "sandbox-contract",
    correlationKey: `contract:pharmacy:${i}`,
    keyword: "pharmacy",
    languageCode: "en",
    point,
  }));
  sent.push(...requests.map((r) => r.correlationKey));

  const submitted = await provider.submitMapsRank(requests);
  console.log(`submit        : statuses ${submitted.outcomes.map((o) => o.status).join(", ")}; cost ${submitted.reportedCostMicroUsd} micro-USD; halted ${submitted.haltedByAccountError}`);
  console.log(`tags          : ${seen.tagsEchoed} of ${seen.tasks} tasks echoed a tag, ${seen.tagValuesMatch} matched what we sent; requests sent ${requests.length}`);

  for (const outcome of submitted.outcomes) {
    if (outcome.status !== "accepted") {
      console.log(`collect       : skipped one (${outcome.status}: ${outcome.reason})`);
      continue;
    }
    let result = await provider.collectMapsRank(outcome.taskRef);
    for (let attempt = 0; result.status === "not_ready" && attempt < 5; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await provider.collectMapsRank(outcome.taskRef);
    }
    if (result.status === "ready") {
      const withPlaceId = result.items.filter((i) => i.placeId !== null).length;
      console.log(`collect       : ready, ${result.items.length} Maps items, ${withPlaceId} with a place id, positions ${result.items.slice(0, 5).map((i) => i.position).join(",")}`);
    } else {
      console.log(`collect       : ${result.status}${result.status === "failed" ? ` (${result.reason})` : ""}`);
    }
  }
  console.log("\nSandbox data is sample data: this proves reach and shape, not values.");
}

main().catch((error) => {
  console.log(`FAIL  ${error instanceof Error ? `${error.name}: ${error.message}` : "unexpected error"}`);
  process.exitCode = 1;
});
