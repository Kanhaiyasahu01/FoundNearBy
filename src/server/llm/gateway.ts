import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  ATTEMPT_TIMEOUT_MS,
  GEMINI_BASE_URL,
  MAX_ANSWER_TOKENS,
  readOpenRouterConfig,
  type OpenRouterConfig,
} from "@/server/llm/config";
import {
  LlmError,
  LlmLimitError,
  LlmNotConfiguredError,
  LlmProviderError,
  LlmSchemaError,
  LlmTimeoutError,
} from "@/server/llm/errors";
import type { AgentKind } from "@/server/llm/kinds";

const completionSchema = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z
          .object({
            content: z.union([z.string(), z.null()]).optional(),
          })
          .optional(),
      })
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      total_tokens: z.number().optional(),
    })
    .optional(),
});

export type StructuredLlmRequest<T> = {
  businessId: string;
  kind: AgentKind;
  system: string;
  user: string;
  /** JSON Schema sent to OpenRouter `response_format`. */
  jsonSchema: Record<string, unknown>;
  /** Zod schema that must validate the model JSON before callers trust it. */
  schema: z.ZodType<T>;
  schemaName: string;
  /** Optional override; defaults to `OPENROUTER_MODEL`. */
  model?: string;
  /** Short ops label stored on the AgentRun (no PII dumps). */
  summary?: string;
};

export type StructuredLlmResult<T> = {
  data: T;
  agentRunId: string;
  model: string;
  totalTokens: number;
};

export type LlmGatewayDeps = {
  config?: OpenRouterConfig | null;
  fetchImpl?: typeof fetch;
  /** When false, skip AgentRun/LlmCall writes (unit tests). */
  persist?: boolean;
};

/** One model to try, and which API serves it. */
type Candidate = { model: string; google: boolean };

/**
 * The only path from FoundNearBy to a language model (ADR-07).
 *
 * Agents call this for structured drafts. It never writes to Google or any
 * channel — callers must create Actions and wait for owner approval.
 */
export async function generateStructured<T>(
  input: StructuredLlmRequest<T>,
  deps: LlmGatewayDeps = {}
): Promise<StructuredLlmResult<T>> {
  const config = deps.config !== undefined ? deps.config : readOpenRouterConfig();
  if (!config) {
    throw new LlmNotConfiguredError(
      "Set GEMINI_API_KEY or OPENROUTER_API_KEY to enable agent drafts"
    );
  }

  const persist = deps.persist !== false;
  const model = input.model?.trim() || config.model;
  const doFetch = deps.fetchImpl ?? fetch;

  // The per-business cap, checked FIRST: a refused call makes no request and writes no row. It counts LlmCall rows
  // (real model calls), not AgentRun rows, which also log non-AI work like the daily pilot.
  if (persist && config.dailyCallLimit) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const used = await prisma.llmCall.count({ where: { createdAt: { gte: since }, agentRun: { businessId: input.businessId } } });
    if (used >= config.dailyCallLimit) throw new LlmLimitError();
  }

  const agentRunId = persist
    ? (
        await prisma.agentRun.create({
          data: {
            businessId: input.businessId,
            kind: input.kind,
            status: "RUNNING",
            summary: input.summary?.slice(0, 200) ?? null,
          },
          select: { id: true },
        })
      ).id
    : `test-run-${input.kind}`;

  const started = Date.now();
  try {
    const ask = ({ model, google }: Candidate, timeoutMs: number) => doFetch(`${google ? GEMINI_BASE_URL : config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${google ? config.gemini!.apiKey : config.apiKey}`,
        "Content-Type": "application/json",
        ...(google ? {} : { "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000", "X-Title": "FoundNearBy" }),
      },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.user },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: input.schemaName,
            strict: true,
            schema: input.jsonSchema,
          },
        },
        // Only when asked for: it can route the call to a provider that stalls (see `requireParameters`).
        ...(!google && config.requireParameters ? { provider: { require_parameters: true } } : {}),
        temperature: 0.4,
        max_tokens: MAX_ANSWER_TOKENS,
        // A per-call model override is a different model: only the configured model gets the setting.
        ...(!google && config.reasoning === "off" && model === config.model ? { reasoning: { enabled: false } } : {}),
      }),
    });

    // A model can be rate limited, unpaid, down, slow or answer with junk: each time the next one is tried, so
    // the owner still gets a real draft. A bad key (401) would fail on every model, so it stops there.
    const models: Candidate[] = [
      ...(config.gemini?.models.map((id) => ({ model: id, google: true })) ?? []),
      ...(config.apiKey
        ? [model, ...(config.fallbackModels ?? []).filter((next) => next !== model)].map((id) => ({ model: id, google: false }))
        : []),
    ];
    const deadline = Date.now() + config.timeoutMs;
    const attempt = async (candidate: Candidate, timeoutMs: number) => {
      const response = await ask(candidate, timeoutMs);
      if (!response.ok) {
        // A bad Gemini key still leaves OpenRouter to try.
        const name = candidate.google ? "Gemini" : "OpenRouter";
        throw Object.assign(new LlmProviderError(`${name} returned HTTP ${response.status}`), {
          fatal: !candidate.google && response.status === 401,
        });
      }
      const raw: unknown = await response.json();
      const parsed = completionSchema.safeParse(raw);
      if (!parsed.success) throw new LlmProviderError("OpenRouter response shape was unexpected");
      const content = parsed.data.choices[0]?.message?.content;
      if (!content) throw new LlmProviderError("OpenRouter returned an empty completion");
      let json: unknown;
      try {
        // Some free models wrap the JSON in a Markdown code block.
        json = JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
      } catch {
        throw new LlmSchemaError("Model did not return valid JSON");
      }
      const data = input.schema.safeParse(json);
      if (!data.success) throw new LlmSchemaError("Model output failed schema validation");
      return { parsed, data };
    };

    let answer: Awaited<ReturnType<typeof attempt>> | undefined;
    for (const [index, candidate] of models.entries()) {
      const left = Math.max(1_000, deadline - Date.now());
      const last = index === models.length - 1;
      try {
        answer = await attempt(candidate, last ? left : Math.min(left, ATTEMPT_TIMEOUT_MS));
        break;
      } catch (error) {
        if (last || (error as { fatal?: boolean }).fatal || Date.now() >= deadline) throw error;
      }
    }
    if (!answer) throw new LlmProviderError("No model answered");
    const { parsed, data } = answer;

    const usage = parsed.data.usage;
    const promptTokens = usage?.prompt_tokens ?? 0;
    const completionTokens = usage?.completion_tokens ?? 0;
    const totalTokens = usage?.total_tokens ?? promptTokens + completionTokens;
    const usedModel = parsed.data.model ?? model;

    if (persist) {
      await prisma.$transaction([
        prisma.llmCall.create({
          data: {
            agentRunId,
            model: usedModel,
            promptTokens,
            completionTokens,
            totalTokens,
            latencyMs: Date.now() - started,
            outcome: "ok",
          },
        }),
        prisma.agentRun.update({
          where: { id: agentRunId },
          data: {
            status: "SUCCEEDED",
            completedAt: new Date(),
            lastError: null,
          },
        }),
      ]);
    }

    return {
      data: data.data,
      agentRunId,
      model: usedModel,
      totalTokens,
    };
  } catch (error) {
    const outcome =
      error instanceof LlmTimeoutError ||
      (error instanceof Error && error.name === "TimeoutError")
        ? "timeout"
        : error instanceof LlmSchemaError
          ? "schema_invalid"
          : error instanceof LlmNotConfiguredError
            ? "not_configured"
            : "provider_error";

    const normalized: LlmError =
      error instanceof LlmError
        ? error
        : error instanceof Error && error.name === "TimeoutError"
          ? new LlmTimeoutError()
          : new LlmProviderError(
              error instanceof Error ? error.message.slice(0, 160) : "LLM call failed"
            );

    if (persist) {
      await prisma.$transaction([
        prisma.llmCall.create({
          data: {
            agentRunId,
            model,
            latencyMs: Date.now() - started,
            outcome,
            errorName: normalized.name,
          },
        }),
        prisma.agentRun.update({
          where: { id: agentRunId },
          data: {
            status: "FAILED",
            completedAt: new Date(),
            lastError: normalized.name,
          },
        }),
      ]);
    }

    throw normalized;
  }
}
