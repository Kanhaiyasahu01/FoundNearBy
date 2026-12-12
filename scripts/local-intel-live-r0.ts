/**
 * Local Intelligence real-test step R0: the only calls to the LIVE DataForSEO API
 * that cost nothing. It reads the account balance, the India location list and the language list, and checks that the
 * balance did not move.
 *
 * Safety:
 *  - GET only, and only the three paths in ALLOWED below. Nothing else can be requested, whatever the env says.
 *  - Refuses to run unless LOCAL_INTEL_R0_CONFIRM=yes is set on the command line (an explicit, per-run OK).
 *  - Credentials come from env (LOCAL_INTEL_DATAFORSEO_LOGIN / _PASSWORD), are never printed or logged.
 *  - Prints status codes, the reported cost, the account balance (your own) and a few location facts. No response bodies.
 *
 * Throwaway probe, not product code. Run: LOCAL_INTEL_R0_CONFIRM=yes npm run local-intel:r0
 */

// A module marker, so this file's names do not collide with other scripts under one TypeScript project.
export {};

const LIVE_HOST = "https://api.dataforseo.com";
const ALLOWED = ["/v3/appendix/user_data", "/v3/serp/google/locations/in", "/v3/serp/google/languages"] as const;
type AllowedPath = (typeof ALLOWED)[number];
const TIMEOUT_MS = 60_000;

type Json = Record<string, unknown>;

const login = process.env.LOCAL_INTEL_DATAFORSEO_LOGIN?.trim();
const password = process.env.LOCAL_INTEL_DATAFORSEO_PASSWORD?.trim();

async function get(path: AllowedPath): Promise<{ http: number; json: Json | null }> {
  if (!ALLOWED.includes(path)) throw new Error("path not allowed");
  const res = await fetch(`${LIVE_HOST}${path}`, {
    method: "GET",
    headers: { authorization: `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => null)) as Json | null;
  return { http: res.status, json };
}

const task0 = (j: Json | null): Json | null => {
  const t = j?.tasks;
  return Array.isArray(t) && t[0] && typeof t[0] === "object" ? (t[0] as Json) : null;
};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

async function readBalance(): Promise<{ balance: number | null; cost: number | null; note: string }> {
  const r = await get("/v3/appendix/user_data");
  const t = task0(r.json);
  const result = Array.isArray(t?.result) && t.result[0] && typeof t.result[0] === "object" ? (t.result[0] as Json) : null;
  const money = (result?.money ?? null) as Json | null;
  if (r.http === 401) return { balance: null, cost: null, note: "401: the API login or password is not accepted by the live API" };
  if (r.http !== 200 || !money) return { balance: null, cost: num(t?.cost), note: `http ${r.http}, status ${num(r.json?.status_code) ?? "?"}` };
  return { balance: num(money.balance), cost: num(t?.cost), note: money.balance === undefined ? `money fields: ${Object.keys(money).join(", ")}` : "ok" };
}

async function main() {
  if (process.env.LOCAL_INTEL_R0_CONFIRM !== "yes") {
    console.log("Not run: set LOCAL_INTEL_R0_CONFIRM=yes to confirm this live-API step (the calls are free).");
    process.exitCode = 1;
    return;
  }
  if (!login || !password) {
    console.log("FAIL  credentials missing in env (LOCAL_INTEL_DATAFORSEO_LOGIN / LOCAL_INTEL_DATAFORSEO_PASSWORD)");
    process.exitCode = 1;
    return;
  }
  console.log(`DataForSEO LIVE read-only check R0 (host ${LIVE_HOST}, GET only, 3 allowed paths)\n`);

  const before = await readBalance();
  console.log(`balance before : ${before.balance === null ? "n/a" : before.balance}  (call cost ${before.cost ?? "n/a"}; ${before.note})`);
  if (before.balance === null) {
    console.log("\nStopping: could not read the balance, so nothing else is called.");
    process.exitCode = 1;
    return;
  }
  if (before.cost !== null && before.cost > 0) {
    console.log("\nStopping: the balance call reported a cost above 0, so no other call is made.");
    process.exitCode = 1;
    return;
  }

  // India locations.
  const loc = await get("/v3/serp/google/locations/in");
  const locTask = task0(loc.json);
  const list = Array.isArray(locTask?.result) ? (locTask.result as Json[]) : [];
  console.log(`\nlocations/in   : http ${loc.http}, ${list.length} locations, call cost ${num(locTask?.cost) ?? "n/a"}`);
  if (list.length > 0) {
    const byType = new Map<string, number>();
    for (const l of list) byType.set(String(l.location_type), (byType.get(String(l.location_type)) ?? 0) + 1);
    console.log(`  by type      : ${[...byType.entries()].map(([k, v]) => `${k} ${v}`).join(", ")}`);
    const country = list.find((l) => l.location_type === "Country");
    console.log(`  country      : ${String(country?.location_name ?? "not found")} = code ${String(country?.location_code ?? "n/a")} (iso ${String(country?.country_iso_code ?? "n/a")})`);
    for (const name of ["Mumbai", "Delhi", "Bengaluru", "Hyderabad", "Chennai", "Pune", "Jaipur"]) {
      const hit = list.find((l) => typeof l.location_name === "string" && (l.location_name as string).startsWith(`${name},`));
      console.log(`  ${name.padEnd(12)} : ${hit ? `code ${String(hit.location_code)} (${String(hit.location_type)})` : "no match by name"}`);
    }
  }

  // Languages.
  const lang = await get("/v3/serp/google/languages");
  const langTask = task0(lang.json);
  const langs = Array.isArray(langTask?.result) ? (langTask.result as Json[]) : [];
  const has = (code: string) => langs.some((l) => l.language_code === code);
  console.log(`\nlanguages      : http ${lang.http}, ${langs.length} languages, call cost ${num(langTask?.cost) ?? "n/a"}; en ${has("en") ? "yes" : "no"}, hi ${has("hi") ? "yes" : "no"}`);

  const after = await readBalance();
  const moved = after.balance === null ? null : Math.round((before.balance - after.balance) * 1e6) / 1e6;
  console.log(`\nbalance after  : ${after.balance === null ? "n/a" : after.balance}`);
  console.log(moved === null ? "balance change: could not be checked" : `balance change: ${moved} (${moved === 0 ? "nothing was charged" : "A CHARGE HAPPENED, STOP AND TELL THE OWNER"})`);
  process.exitCode = moved === 0 ? 0 : 1;
}

main().catch((e) => {
  console.log(`FAIL  unexpected error: ${e instanceof Error ? e.name : "unknown"}`);
  process.exitCode = 1;
});
