import { z } from "zod";
import { generateStructured } from "@/server/llm/gateway";
import { AGENT_KIND } from "@/server/llm/kinds";
import { LlmLimitError } from "@/server/llm/errors";
import type { OpenRouterConfig } from "@/server/llm/config";

const llmCallCount = jest.fn();
const agentRunCreate = jest.fn();
const agentRunUpdate = jest.fn();
const llmCallCreate = jest.fn();
const transaction = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    llmCall: {
      count: (...args: unknown[]) => llmCallCount(...args),
      create: (...args: unknown[]) => llmCallCreate(...args),
    },
    agentRun: {
      create: (...args: unknown[]) => agentRunCreate(...args),
      update: (...args: unknown[]) => agentRunUpdate(...args),
    },
    $transaction: (...args: unknown[]) => transaction(...args),
  },
}));

const config: OpenRouterConfig = {
  apiKey: "sk-or-test",
  baseUrl: "https://openrouter.ai/api/v1",
  model: "z-ai/glm-4.7-flash",
  timeoutMs: 5_000,
  dailyCallLimit: 3,
};

const input = {
  businessId: "biz_1",
  kind: AGENT_KIND.REPUTATION_REVIEW_REPLY,
  system: "Draft a short reply.",
  user: "Review: Great.",
  jsonSchema: { type: "object", properties: { reply: { type: "string" } }, required: ["reply"], additionalProperties: false },
  schema: z.object({ reply: z.string() }),
  schemaName: "review_reply",
};

const okResponse = () =>
  jest.fn(async () => new Response(JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify({ reply: "Thanks" }) } }] }), { status: 200 }));

beforeEach(() => {
  jest.resetAllMocks();
  agentRunCreate.mockResolvedValue({ id: "run_1" });
  transaction.mockResolvedValue([]);
});

describe("the per-business daily AI call limit", () => {
  it("refuses once the business has used its calls, BEFORE any request is made or any row is written", async () => {
    llmCallCount.mockResolvedValue(3);
    const fetchImpl = okResponse();

    await expect(generateStructured(input, { config, fetchImpl: fetchImpl as unknown as typeof fetch })).rejects.toBeInstanceOf(LlmLimitError);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(agentRunCreate).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("counts real model calls (LlmCall) for THIS business in the last 24 hours, not other work", async () => {
    llmCallCount.mockResolvedValue(0);
    const before = Date.now();
    await generateStructured(input, { config, fetchImpl: okResponse() as unknown as typeof fetch });

    const where = llmCallCount.mock.calls[0][0].where;
    expect(where.agentRun).toEqual({ businessId: "biz_1" });
    const since = (where.createdAt.gte as Date).getTime();
    expect(before - since).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000 - 1000);
    expect(before - since).toBeLessThan(24 * 60 * 60 * 1000 + 5000);
  });

  it("lets a call through while under the limit", async () => {
    llmCallCount.mockResolvedValue(2);
    const result = await generateStructured(input, { config, fetchImpl: okResponse() as unknown as typeof fetch });
    expect(result.data).toEqual({ reply: "Thanks" });
    expect(agentRunCreate).toHaveBeenCalledTimes(1);
  });

  it("does not check when the config has no limit, or when nothing is persisted (unit tests)", async () => {
    await generateStructured(input, { config: { ...config, dailyCallLimit: undefined }, fetchImpl: okResponse() as unknown as typeof fetch });
    await generateStructured(input, { config, fetchImpl: okResponse() as unknown as typeof fetch, persist: false });
    expect(llmCallCount).not.toHaveBeenCalled();
  });

  it("is a kind of LlmError with its own name, so callers can tell it from a failure", () => {
    const error = new LlmLimitError();
    expect(error.name).toBe("LlmLimitError");
    expect(error).toBeInstanceOf(Error);
  });
});
