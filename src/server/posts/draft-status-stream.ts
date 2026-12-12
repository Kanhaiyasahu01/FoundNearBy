import type { DraftProgress } from "@/server/posts/draft-status-model";

/** Server-Sent Events frame: a named event with a JSON body. */
export function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export type DraftStreamOptions = {
  /** Reads the current progress (one indexed query). Must be tenant-scoped. */
  load: () => Promise<DraftProgress>;
  /** Stops the stream early, for example when the client disconnects. */
  signal: AbortSignal;
  intervalMs?: number;
  /** Hard cap on how long one stream may stay open. */
  maxMs?: number;
  /** A comment line this often keeps idle proxies from closing the connection. */
  pingEveryMs?: number;
};

/**
 * Stream drafting progress as SSE: an event only when something changed, a
 * `done` event (then close) once the request is no longer active, and a
 * `timeout` event if it outlives `maxMs`. The loop polls Postgres on the
 * server, so the browser holds one cheap connection instead of re-rendering the
 * whole page. A read failure ends the stream with an `error` event (the client
 * falls back to a normal reload) rather than looping on a broken database.
 */
export function createDraftProgressStream(
  options: DraftStreamOptions
): ReadableStream<Uint8Array> {
  const intervalMs = options.intervalMs ?? 1500;
  const maxMs = options.maxMs ?? 150_000;
  const pingEveryMs = options.pingEveryMs ?? 15_000;
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => controller.enqueue(encoder.encode(text));
      const startedAt = Date.now();
      let lastSent = "";
      let lastPing = startedAt;

      try {
        while (!options.signal.aborted) {
          const progress = await options.load();
          const body = JSON.stringify(progress);
          if (body !== lastSent) {
            lastSent = body;
            send(formatSseEvent("progress", progress));
          }
          if (!progress.active) {
            send(formatSseEvent("done", progress));
            break;
          }
          const now = Date.now();
          if (now - startedAt >= maxMs) {
            send(formatSseEvent("timeout", {}));
            break;
          }
          if (now - lastPing >= pingEveryMs) {
            lastPing = now;
            send(": ping\n\n");
          }
          await new Promise<void>((resolve) => {
            // A signal that already aborted never fires again: do not wait.
            if (options.signal.aborted) return resolve();
            const timer = setTimeout(resolve, intervalMs);
            options.signal.addEventListener(
              "abort",
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true }
            );
          });
        }
      } catch (error) {
        console.error("draft progress stream failed", {
          error: error instanceof Error ? error.name : "UnknownError",
        });
        send(formatSseEvent("error", {}));
      } finally {
        controller.close();
      }
    },
  });
}
