import type { HttpRequest, HttpResponse, HttpTransport } from "@/server/local-intel/ports/transport";

/**
 * An offline stand-in for the DataForSEO network, used by the adapter tests (rule 13 and 16). It lives only under
 * `__tests__/`: the module has no fake-data path. Two pieces: a scripted transport for exact-failure tests, and a small
 * replica that behaves like the vendor for Maps tasks.
 */

/** One scripted step: a response, or an error to throw as a network failure. */
export type Step = HttpResponse | Error | ((request: HttpRequest) => HttpResponse | Error);

/** A transport plus the requests it has seen. */
export type RecordingTransport = { readonly transport: HttpTransport; readonly calls: HttpRequest[] };

/** Plays the steps in order, one per request. A request with no step left fails the test loudly. */
export function scriptedTransport(...steps: Step[]): RecordingTransport {
  const calls: HttpRequest[] = [];
  const queue = [...steps];
  const transport: HttpTransport = async (request) => {
    calls.push(request);
    const step = queue.shift();
    if (step === undefined) throw new Error(`replica: no scripted response left for ${request.method} ${request.url}`);
    const resolved = typeof step === "function" ? step(request) : step;
    if (resolved instanceof Error) throw resolved;
    return resolved;
  };
  return { transport, calls };
}

/** A JSON answer. */
export const json = (body: unknown, status = 200): HttpResponse => ({ status, bodyText: JSON.stringify(body) });

/** A task as the vendor returns it. */
export function task(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: "task-1", status_code: 20100, status_message: "Task Created.", cost: 0.0006, data: { tag: "k1" }, result: null, ...overrides };
}

/** An answer wrapper as the vendor returns it. */
export function envelope(tasks: Record<string, unknown>[], overrides: Record<string, unknown> = {}): HttpResponse {
  return json({ status_code: 20000, status_message: "Ok.", cost: 0, tasks, ...overrides });
}

/** A Maps result item as the vendor returns it. */
export function mapsItem(rankGroup: number | null, placeId: string | null, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: "maps_search",
    rank_group: rankGroup,
    rank_absolute: rankGroup,
    title: placeId === null ? null : `Biz ${placeId}`,
    place_id: placeId,
    address: "1 Main St",
    category: "Pharmacy",
    additional_categories: ["Health"],
    rating: { value: 4.5, votes_count: 120 },
    ...overrides,
  };
}

/** The finished-task answer of the Maps task_get endpoint. */
export function mapsTaskGet(items: Record<string, unknown>[], overrides: Record<string, unknown> = {}): HttpResponse {
  return envelope([{ id: "task-1", status_code: 20000, status_message: "Ok.", cost: 0, result: [{ items }], ...overrides }]);
}

/** The free account answer with a balance in dollars. */
export function userData(balance: number, overrides: Record<string, unknown> = {}): HttpResponse {
  return envelope([{ id: "t", status_code: 20000, cost: 0, result: [{ money: { balance } }], ...overrides }]);
}

/** Options for the Maps replica. */
export type MapsReplicaOptions = {
  /** Items to answer with, per correlation key. Missing keys answer with an empty list. */
  readonly itemsByKey?: Readonly<Record<string, Record<string, unknown>[]>>;
  /** Items to answer with, computed from the correlation key (used when the key includes an id made at run time). */
  readonly itemsFor?: (correlationKey: string) => Record<string, unknown>[];
  /** Answer task_get with "still in the queue" (status 40602) for every task. */
  readonly notReady?: boolean;
  /** Answer task_get with a failed task for these correlation keys. */
  readonly failTaskGetFor?: (correlationKey: string) => boolean;
  /** Whether task_post echoes the tag back, as the real vendor documents. The sandbox may not. */
  readonly echoTag?: boolean;
  /** Price per task in dollars, reported on task_post. */
  readonly pricePerTask?: number;
  /** The live account balance in dollars the free balance call answers with. Default 1. A negative value makes it fail. */
  readonly balanceUsd?: number;
};

/**
 * Behaves like the vendor for Maps: task_post accepts up to 100 tasks, gives each an id and (by default) echoes its tag, and
 * task_get returns the items stored for that tag. Records every request.
 */
export function mapsReplica(options: MapsReplicaOptions = {}): RecordingTransport & { readonly posted: () => string[] } {
  const { itemsByKey = {}, itemsFor, notReady = false, failTaskGetFor, echoTag = true, pricePerTask = 0.0006, balanceUsd = 1 } = options;
  const keyByTaskId = new Map<string, string>();
  const postedKeys: string[] = [];
  const calls: HttpRequest[] = [];
  const transport: HttpTransport = async (request) => {
    calls.push(request);
    if (request.method === "GET" && request.url.endsWith("/v3/appendix/user_data")) {
      if (balanceUsd < 0) return json({}, 500);
      return userData(balanceUsd);
    }
    if (request.method === "POST" && request.url.endsWith("/v3/serp/google/maps/task_post")) {
      const body = JSON.parse(request.body ?? "[]") as { tag: string }[];
      if (body.length > 100) return json({ status_code: 40000, status_message: "too many tasks", tasks: [] });
      const tasks = body.map((entry) => {
        const id = `task-${keyByTaskId.size + 1}`;
        keyByTaskId.set(id, entry.tag);
        postedKeys.push(entry.tag);
        return { id, status_code: 20100, status_message: "Task Created.", cost: pricePerTask, ...(echoTag ? { data: { tag: entry.tag } } : {}), result: null };
      });
      return json({ status_code: 20000, status_message: "Ok.", cost: pricePerTask * body.length, tasks });
    }
    if (request.method === "GET" && request.url.includes("/v3/serp/google/maps/task_get/advanced/")) {
      const id = decodeURIComponent(request.url.split("/").pop() ?? "");
      const key = keyByTaskId.get(id);
      if (key === undefined) return envelope([{ id, status_code: 40400, status_message: "Not found." }]);
      if (notReady) return envelope([{ id, status_code: 40602, status_message: "Task In Queue." }]);
      if (failTaskGetFor?.(key)) return envelope([{ id, status_code: 40501, status_message: "Invalid Field." }]);
      return envelope([{ id, status_code: 20000, status_message: "Ok.", cost: 0, result: [{ items: itemsFor ? itemsFor(key) : (itemsByKey[key] ?? []) }] }]);
    }
    throw new Error(`replica: unexpected ${request.method} ${request.url}`);
  };
  return { transport, calls, posted: () => postedKeys };
}
