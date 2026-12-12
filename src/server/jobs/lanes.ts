/**
 * Lanes keep slow work from starving fast work. Every job type belongs to one
 * lane; each lane has its own concurrency and timeout, and a worker process
 * serves the lanes it is told to. Pure data: no framework or database imports,
 * so the worker script, the web process and tests all read the same rules.
 */
export type Lane = "quick" | "heavy";

export type LaneConfig = {
  /** Jobs a single worker process runs at once in this lane. */
  concurrency: number;
  /** A job over this is aborted and retried (its lock is heartbeated until then). */
  timeoutMs: number;
  /** May the web process run this lane's jobs right after a request? */
  inWebProcess: boolean;
};

/**
 * `quick`: short calls (a GBP write, an audit) that may start right after the
 * owner's tap. `heavy`: minutes-long work (website generation, crawls) that
 * only a dedicated worker ever runs, never a web request.
 */
export const LANES: Readonly<Record<Lane, LaneConfig>> = {
  quick: { concurrency: 4, timeoutMs: 2 * 60 * 1000, inWebProcess: true },
  heavy: { concurrency: 2, timeoutMs: 15 * 60 * 1000, inWebProcess: false },
};

const LANE_NAMES = Object.keys(LANES) as Lane[];

/** Job types that belong to any of `lanes`, given the type -> lane registry. */
export function typesInLanes(
  laneByType: Readonly<Record<string, Lane>>,
  lanes: readonly Lane[]
): string[] {
  return Object.entries(laneByType)
    .filter(([, lane]) => lanes.includes(lane))
    .map(([type]) => type);
}

/** Lanes the web process may run inline. */
export function webLanes(): Lane[] {
  return LANE_NAMES.filter((lane) => LANES[lane].inWebProcess);
}

/**
 * Lanes a worker should serve, from `WORKER_LANES` ("quick,heavy"). Unset
 * means all of them; an unknown name is a deployment mistake and fails loudly
 * instead of silently serving nothing.
 */
export function parseWorkerLanes(raw: string | undefined): Lane[] {
  const names = (raw ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) return [...LANE_NAMES];

  return names.map((name) => {
    if (!LANE_NAMES.includes(name as Lane)) {
      throw new Error(`Unknown WORKER_LANES entry "${name}" (expected ${LANE_NAMES.join(", ")})`);
    }
    return name as Lane;
  });
}
