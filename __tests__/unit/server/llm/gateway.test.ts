import { z } from "zod";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";
import {
  LlmNotConfiguredError,
  LlmProviderError,
  LlmSchemaError,
} from "@/server/llm/errors";
import type { OpenRouterConfig } from "@/server/llm/config";

const draftSchema = z.object({
  reply: z.string().min(1).max(500),
});

const jsonSchema = {
  type: "object",
  properties: { reply: { type: "string" } },
  required: ["reply"],
  additionalProperties: false,
};

const config: OpenRouterConfig = {
  apiKey: "sk-or-test",
  baseUrl: "https://openrouter.ai/api/v1",
  model: "z-ai/glm-4.7-flash",
  timeoutMs: 5_000,
};

const baseInput = {
  businessId: "b1",
  kind: AGENT_KIND.REPUTATION_REVIEW_REPLY,
  system: "Draft a short review reply. Use only the facts given.",
  user: "Review: Great haircut.",
  jsonSchema,
  schema: draftSchema,
  schemaName: "review_reply",
  summary: "Draft reply for review r1",
};

describe("generateStructured", () => {
  it("tries the next free model when the configured one is refused", async () => {
    const answers = [
      new Response("payment required", { status: 402 }),
      new Response(JSON.stringify({ model: "free", choices: [{ message: { content: JSON.stringify({ reply: "Thanks" }) } }] }), { status: 200 }),
    ];
    const fetchImpl = jest.fn(async () => answers.shift() as Response);

    const result = await generateStructured(baseInput, {
      config: { ...config, fallbackModels: ["vendor/model:free"] },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      persist: false,
    });

    expect(result.data).toEqual({ reply: "Thanks" });
    const bodies = (fetchImpl.mock.calls as unknown as [string, RequestInit][]).map(
      ([, init]) => JSON.parse(String(init.body)) as { model: string; max_tokens: number }
    );
    expect(bodies.map((body) => body.model)).toEqual([config.model, "vendor/model:free"]);
    expect(bodies[0]!.max_tokens).toBeGreaterThan(0);
  });

  it("moves on after a timeout or an unusable answer, but not after a bad key", async () => {
    const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
    const steps: (() => Response)[] = [
      () => {
        throw Object.assign(new Error("slow"), { name: "TimeoutError" });
      },
      () => reply("not json"),
      () => reply('```json\n{"reply":"Thanks"}\n```'),
    ];
    const fetchImpl = jest.fn(async () => steps.shift()!());
    const result = await generateStructured(baseInput, {
      config: { ...config, fallbackModels: ["a:free", "b:free"] },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      persist: false,
    });
    expect(result.data).toEqual({ reply: "Thanks" });

    const refused = jest.fn(async () => new Response("no", { status: 401 }));
    await expect(
      generateStructured(baseInput, {
        config: { ...config, fallbackModels: ["a:free"] },
        fetchImpl: refused as unknown as typeof fetch,
        persist: false,
      })
    ).rejects.toThrow("401");
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it("asks Gemini first and falls back to OpenRouter, even on a bad Gemini key", async () => {
    const answers = [
      new Response("bad key", { status: 401 }),
      new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"Thanks"}' } }] }), { status: 200 }),
    ];
    const fetchImpl = jest.fn(async () => answers.shift() as Response);

    await generateStructured(baseInput, {
      config: { ...config, gemini: { apiKey: "g-key", models: ["gemini-x"] } },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      persist: false,
    });

    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url]) => new URL(url).host)).toEqual(["generativelanguage.googleapis.com", "openrouter.ai"]);
    expect(JSON.parse(String(calls[0]![1].body))).not.toHaveProperty("reasoning");
  });

  it("throws when the gateway is not configured", async () => {
    await expect(
      generateStructured(baseInput, { config: null, persist: false })
    ).rejects.toBeInstanceOf(LlmNotConfiguredError);
  });

  it("returns Zod-validated data from a structured completion", async () => {
    const fetchImpl = jest.fn(async () =>
      new Response(
        JSON.stringify({
          model: "z-ai/glm-4.7-flash",
          choices: [{ message: { content: JSON.stringify({ reply: "Thank you!" }) } }],
          usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
        }),
        { status: 200 }
      )
    );

    const result = await generateStructured(baseInput, {
      config,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      persist: false,
    });

    expect(result.data).toEqual({ reply: "Thank you!" });
    expect(result.totalTokens).toBe(14);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      response_format: { type: string };
      provider?: { require_parameters: boolean };
    };
    expect(body.response_format.type).toBe("json_schema");
    // Not forced: it routed every call to a provider that stalled (2026-11-26).
    expect(body.provider).toBeUndefined();
  });

  it("forces providers that support every parameter only when the config asks for it", async () => {
    const fetchImpl = jest.fn(async () =>
      new Response(JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify({ reply: "Thanks" }) } }] }), { status: 200 })
    );
    await generateStructured(baseInput, {
      config: { ...config, requireParameters: true },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      persist: false,
    });
    const body = JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as {
      provider?: { require_parameters: boolean };
    };
    expect(body.provider).toEqual({ require_parameters: true });
  });

  describe("reasoning setting", () => {
    const ok = () =>
      jest.fn(async () =>
        new Response(
          JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify({ reply: "Thanks" }) } }] }),
          { status: 200 }
        )
      );
    const sentBody = (fetchImpl: ReturnType<typeof ok>) =>
      JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>;

    it("turns thinking off in the request when the config says off", async () => {
      const fetchImpl = ok();
      await generateStructured(baseInput, {
        config: { ...config, reasoning: "off" },
        fetchImpl: fetchImpl as unknown as typeof fetch,
        persist: false,
      });
      expect(sentBody(fetchImpl).reasoning).toEqual({ enabled: false });
    });

    it("sends nothing about reasoning when it is default or unset", async () => {
      for (const reasoning of ["default", undefined] as const) {
        const fetchImpl = ok();
        await generateStructured(baseInput, {
          config: { ...config, reasoning },
          fetchImpl: fetchImpl as unknown as typeof fetch,
          persist: false,
        });
        expect(sentBody(fetchImpl)).not.toHaveProperty("reasoning");
      }
    });

    it("does not apply it to a different model chosen for one call", async () => {
      const fetchImpl = ok();
      await generateStructured(
        { ...baseInput, model: "openai/gpt-4o-mini" },
        { config: { ...config, reasoning: "off" }, fetchImpl: fetchImpl as unknown as typeof fetch, persist: false }
      );
      expect(sentBody(fetchImpl)).not.toHaveProperty("reasoning");
    });
  });

  it("rejects completions that fail the schema", async () => {
    const fetchImpl = jest.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ reply: "" }) } }],
        }),
        { status: 200 }
      )
    ) as typeof fetch;

    await expect(
      generateStructured(baseInput, { config, fetchImpl, persist: false })
    ).rejects.toBeInstanceOf(LlmSchemaError);
  });

  it("surfaces provider HTTP failures", async () => {
    const fetchImpl = jest.fn(async () =>
      new Response("nope", { status: 502 })
    ) as typeof fetch;

    await expect(
      generateStructured(baseInput, { config, fetchImpl, persist: false })
    ).rejects.toBeInstanceOf(LlmProviderError);
  });
});
