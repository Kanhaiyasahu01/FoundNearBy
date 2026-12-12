/**
 * Slice 0 gate for Local Intelligence: one DataForSEO SANDBOX call per endpoint family we plan
 * to use, to learn which ones the sandbox really accepts and what shape they answer in.
 *
 * Safety:
 *  - The host is a constant (sandbox.dataforseo.com). Nothing here can reach the live API, whatever the env says.
 *  - Credentials are read from env (LOCAL_INTEL_DATAFORSEO_LOGIN / _PASSWORD), never printed, never logged.
 *  - Only status codes, the reported cost and a few shape facts are printed. No response bodies.
 *
 * This is a throwaway probe, not product code. Slice 2 replaces it with the contract smoke test of the real adapter.
 * Run: npm run local-intel:sandbox-check
 */

// A module marker, so this file's names do not collide with other scripts under one TypeScript project.
export {};

const SANDBOX_HOST = "https://sandbox.dataforseo.com";
const TIMEOUT_MS = 60_000;
const OK = 20000;
const CREATED = 20100;
const NOT_READY = [40601, 40602];

type Json = Record<string, unknown>;
type Call = { http: number; json: Json | null };
type Row = { label: string; verdict: "PASS" | "FAIL" | "NOTE"; detail: string };

const rows: Row[] = [];
const record = (label: string, verdict: Row["verdict"], detail: string) => {
  rows.push({ label, verdict, detail });
  console.log(`${verdict.padEnd(4)}  ${label.padEnd(34)} ${detail}`);
};

const login = process.env.LOCAL_INTEL_DATAFORSEO_LOGIN?.trim();
const password = process.env.LOCAL_INTEL_DATAFORSEO_PASSWORD?.trim();
const authHeader = login && password ? `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}` : null;

async function call(method: "GET" | "POST", path: string, body?: unknown): Promise<Call> {
  const res = await fetch(`${SANDBOX_HOST}${path}`, {
    method,
    headers: {
      authorization: authHeader ?? "",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => null)) as Json | null;
  return { http: res.status, json };
}

const asNum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const firstTask = (c: Call): Json | null => {
  const tasks = c.json?.tasks;
  return Array.isArray(tasks) && tasks[0] && typeof tasks[0] === "object" ? (tasks[0] as Json) : null;
};
const firstResult = (task: Json | null): Json | null => {
  const r = task?.result;
  return Array.isArray(r) && r[0] && typeof r[0] === "object" ? (r[0] as Json) : null;
};
const itemsOf = (result: Json | null): Json[] => {
  const items = result?.items;
  return Array.isArray(items) ? (items.filter((i) => i && typeof i === "object") as Json[]) : [];
};
const costText = (task: Json | null) => {
  const c = asNum(task?.cost);
  return c === null ? "cost n/a" : `cost ${c}`;
};
const failText = (c: Call, task: Json | null) =>
  `http ${c.http}, status ${asNum(c.json?.status_code) ?? "?"}/${asNum(task?.status_code) ?? "?"} ${String(task?.status_message ?? c.json?.status_message ?? "").slice(0, 80)}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Live-style call: one POST, the answer is in the response. */
async function probeLive(label: string, path: string, body: unknown, describe: (task: Json | null) => string) {
  try {
    const c = await call("POST", path, [body]);
    const task = firstTask(c);
    if (c.http === 200 && task?.status_code === OK) {
      record(label, "PASS", `${costText(task)}; ${describe(task)}`);
    } else {
      record(label, "FAIL", failText(c, task));
    }
  } catch (e) {
    record(label, "FAIL", `request error: ${e instanceof Error ? e.name : "unknown"}`);
  }
}

/** Queued call: task_post, then task_get by the returned id. */
async function probeQueued(label: string, postPath: string, getPath: string, body: unknown, describe: (result: Json | null) => string) {
  try {
    const posted = await call("POST", postPath, [body]);
    const postTask = firstTask(posted);
    const id = typeof postTask?.id === "string" ? postTask.id : null;
    if (posted.http !== 200 || !id || (postTask?.status_code !== CREATED && postTask?.status_code !== OK)) {
      record(`${label} (post)`, "FAIL", failText(posted, postTask));
      return;
    }
    record(`${label} (post)`, "PASS", `task id received; ${costText(postTask)}`);
    let got: Call | null = null;
    let task: Json | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      got = await call("GET", `${getPath}${encodeURIComponent(id)}`);
      task = firstTask(got);
      if (!NOT_READY.includes(asNum(task?.status_code) ?? 0)) break;
      await sleep(1500);
    }
    if (got && got.http === 200 && task?.status_code === OK) {
      record(`${label} (get)`, "PASS", describe(firstResult(task)));
    } else if (got) {
      record(`${label} (get)`, "FAIL", failText(got, task));
    }
  } catch (e) {
    record(label, "FAIL", `request error: ${e instanceof Error ? e.name : "unknown"}`);
  }
}

async function main() {
  console.log(`DataForSEO SANDBOX check (host ${SANDBOX_HOST}, never the live API)\n`);

  if (process.env.LOCAL_INTEL_DATAFORSEO_ENV && process.env.LOCAL_INTEL_DATAFORSEO_ENV !== "sandbox") {
    record("env setting", "NOTE", "LOCAL_INTEL_DATAFORSEO_ENV is not 'sandbox'; this script ignores it and always uses the sandbox");
  }
  if (!authHeader) {
    const missing = [!login && "LOCAL_INTEL_DATAFORSEO_LOGIN", !password && "LOCAL_INTEL_DATAFORSEO_PASSWORD"].filter(Boolean);
    record("credentials", "FAIL", `missing in env: ${missing.join(", ")} (names only; values are never printed)`);
    return;
  }
  record("credentials", "PASS", "both variables are set (values not shown)");

  // Account and free helper endpoints.
  try {
    const c = await call("GET", "/v3/appendix/user_data");
    const task = firstTask(c);
    if (c.http === 200 && (c.json?.status_code === OK || task?.status_code === OK)) {
      const money = (firstResult(task)?.money ?? null) as Json | null;
      record("balance (appendix/user_data)", "PASS", money ? "answers with a money block" : "answers (no money block seen)");
    } else if (c.http === 401) {
      record("balance (appendix/user_data)", "FAIL", "401: the API login or password is not accepted");
    } else {
      record("balance (appendix/user_data)", "NOTE", failText(c, task));
    }
  } catch (e) {
    record("balance (appendix/user_data)", "FAIL", `request error: ${e instanceof Error ? e.name : "unknown"}`);
  }

  try {
    const c = await call("GET", "/v3/serp/google/locations/in");
    const task = firstTask(c);
    const list = Array.isArray(task?.result) ? (task.result as Json[]) : [];
    const country = list.find((l) => l.location_type === "Country");
    record(
      "India location (serp locations)",
      list.length > 0 ? "PASS" : "NOTE",
      list.length > 0 ? `${list.length} locations; country code ${String(country?.location_code ?? "not found")} (DUMMY in the sandbox; real codes come from the live free list, see R0)` : failText(c, task),
    );
  } catch (e) {
    record("India location (serp locations)", "FAIL", `request error: ${e instanceof Error ? e.name : "unknown"}`);
  }

  // L1 heat map: Maps search at one coordinate (the shape the grid will use).
  await probeQueued(
    "Maps search (L1)",
    "/v3/serp/google/maps/task_post",
    "/v3/serp/google/maps/task_get/advanced/",
    { keyword: "pharmacy", location_coordinate: "40.7128000,-74.0060000,13z", language_code: "en", device: "mobile", depth: 20, search_this_area: false },
    (result) => {
      const items = itemsOf(result).filter((i) => i.type === "maps_search");
      const withId = items.filter((i) => typeof i.place_id === "string").length;
      const withRating = items.filter((i) => i.rating && typeof i.rating === "object").length;
      const withCat = items.filter((i) => typeof i.category === "string").length;
      return `${items.length} maps results; ${withId} with place_id, ${withRating} with rating, ${withCat} with category`;
    },
  );

  // L2 competitor profiles.
  const placeKeyword = "place_id:ChIJN1t_tDeuEmsRUsoyG83frY4";
  await probeQueued(
    "Business Info (L2)",
    "/v3/business_data/google/my_business_info/task_post",
    "/v3/business_data/google/my_business_info/task_get/",
    { keyword: placeKeyword, location_code: 2840, language_code: "en" },
    (result) => {
      const item = itemsOf(result)[0];
      const has = (k: string) => (item && k in item ? "yes" : "no");
      return `items ${itemsOf(result).length}; category ${has("category")}, additional_categories ${has("additional_categories")}, total_photos ${has("total_photos")}, rating ${has("rating")}, attributes ${has("attributes")}`;
    },
  );
  await probeQueued(
    "Business Updates (L2)",
    "/v3/business_data/google/my_business_updates/task_post",
    "/v3/business_data/google/my_business_updates/task_get/",
    { keyword: placeKeyword, location_code: 2840, language_code: "en", depth: 10 },
    (result) => {
      const posts = itemsOf(result).filter((i) => i.type === "google_business_post");
      return `${posts.length} posts; timestamp ${posts.some((p) => typeof p.timestamp === "string") ? "yes" : "no"}`;
    },
  );

  // L3 AI visibility (live endpoints).
  const prompt = "best pharmacy near Times Square";
  const itemCount = (task: Json | null) => `items ${itemsOf(firstResult(task)).length}`;
  await probeLive("AI: ChatGPT scraper (L3)", "/v3/ai_optimization/chat_gpt/llm_scraper/live/advanced", { keyword: prompt, location_code: 2840, language_code: "en", force_web_search: true }, itemCount);
  await probeLive("AI: Gemini scraper (L3)", "/v3/ai_optimization/gemini/llm_scraper/live/advanced", { keyword: prompt, location_code: 2840, language_code: "en" }, itemCount);
  await probeLive("AI: Perplexity responses (L3)", "/v3/ai_optimization/perplexity/llm_responses/live", { user_prompt: prompt, model_name: "sonar", web_search_country_iso_code: "US" }, itemCount);
  await probeLive("AI: Google AI Overview (L3)", "/v3/serp/google/organic/live/advanced", { keyword: prompt, location_code: 2840, language_code: "en", device: "mobile", depth: 10, load_async_ai_overview: true }, itemCount);

  // L4 search volume: the result is a list with one row per keyword.
  await probeLive("Google Ads volume (L4)", "/v3/keywords_data/google_ads/search_volume/live", { keywords: ["pharmacy near me", "24 hour pharmacy"], location_code: 2840, language_code: "en" }, (task) => {
    const rowsOut = Array.isArray(task?.result) ? (task.result as Json[]) : [];
    return `${rowsOut.length} keyword rows; search_volume ${rowsOut.some((k) => "search_volume" in k) ? "yes" : "no"}, cpc ${rowsOut.some((k) => "cpc" in k) ? "yes" : "no"}`;
  });
}

main()
  .catch((e) => {
    record("script", "FAIL", `unexpected error: ${e instanceof Error ? e.name : "unknown"}`);
  })
  .finally(() => {
    const fails = rows.filter((r) => r.verdict === "FAIL").length;
    const passes = rows.filter((r) => r.verdict === "PASS").length;
    console.log(`\n${passes} passed, ${fails} failed, ${rows.length - passes - fails} notes. Sandbox data is dummy data; this proves reach and shape, not values.`);
    process.exitCode = fails > 0 ? 1 : 0;
  });
