import type { DraftProgress } from "@/server/posts/draft-status-model";
import {
  createDraftProgressStream,
  formatSseEvent,
} from "@/server/posts/draft-status-stream";

function progress(phase: DraftProgress["phase"], active: boolean): DraftProgress {
  return { phase, title: phase, detail: `${phase} detail`, active };
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value);
  }
}

describe("formatSseEvent", () => {
  it("writes a named event with a JSON body and a blank-line terminator", () => {
    expect(formatSseEvent("progress", { a: 1 })).toBe(
      'event: progress\ndata: {"a":1}\n\n'
    );
  });
});

describe("createDraftProgressStream", () => {
  it("sends each change once, then done, then closes", async () => {
    const steps = [
      progress("queued", true),
      progress("queued", true), // unchanged: must not be sent twice
      progress("writing", true),
      progress("done", false),
    ];
    const load = jest.fn(async () => steps.shift() ?? progress("done", false));

    const text = await readAll(
      createDraftProgressStream({
        load,
        signal: new AbortController().signal,
        intervalMs: 1,
      })
    );

    const events = [...text.matchAll(/event: (\w+)\n/g)].map((m) => m[1]);
    expect(events).toEqual(["progress", "progress", "progress", "done"]);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it("closes with a timeout event when the request never finishes", async () => {
    const text = await readAll(
      createDraftProgressStream({
        load: async () => progress("queued", true),
        signal: new AbortController().signal,
        intervalMs: 1,
        maxMs: 10,
      })
    );
    expect(text).toContain("event: timeout");
    expect(text).not.toContain("event: done");
  });

  it("stops reading the database when the client disconnects", async () => {
    const controller = new AbortController();
    const load = jest.fn(async () => {
      controller.abort();
      return progress("queued", true);
    });

    await readAll(
      createDraftProgressStream({ load, signal: controller.signal, intervalMs: 5_000 })
    );
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("sends an error event, not details, when the read fails", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const text = await readAll(
      createDraftProgressStream({
        load: async () => {
          throw new Error("postgres://user:secret@host refused");
        },
        signal: new AbortController().signal,
      })
    );
    expect(text).toContain("event: error");
    expect(text).not.toContain("secret");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
    log.mockRestore();
  });

  it("emits a keep-alive comment on a long quiet stretch", async () => {
    const steps = [progress("queued", true), progress("queued", true), progress("done", false)];
    const text = await readAll(
      createDraftProgressStream({
        load: async () => steps.shift() ?? progress("done", false),
        signal: new AbortController().signal,
        intervalMs: 5,
        pingEveryMs: 1,
      })
    );
    expect(text).toContain(": ping");
  });
});
