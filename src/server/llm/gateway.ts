import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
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
      "Set OPENROUTER_API_KEY to enable agent drafts"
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
    const ask = (model: string) => doFetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
        "X-Title": "FoundNearBy",
      },
      signal: AbortSignal.timeout(config.timeoutMs),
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
        ...(config.requireParameters ? { provider: { require_parameters: true } } : {}),
        temperature: 0.4,
        max_tokens: MAX_ANSWER_TOKENS,
        // A per-call model override is a different model: only the configured model gets the setting.
        ...(config.reasoning === "off" && model === config.model ? { reasoning: { enabled: false } } : {}),
      }),
    });

    let response = await ask(model);
    // 402: the account cannot pay for this model. A free one still gives the owner a real draft.
    if (response.status === 402 && config.fallbackModel && config.fallbackModel !== model) {
      response = await ask(config.fallbackModel);
    }

    if (!response.ok) {
      throw new LlmProviderError(`OpenRouter returned HTTP ${response.status}`);
    }

    const raw: unknown = await response.json();
    const parsed = completionSchema.safeParse(raw);
    if (!parsed.success) {
      throw new LlmProviderError("OpenRouter response shape was unexpected");
    }

    const content = parsed.data.choices[0]?.message?.content;
    if (!content) {
      throw new LlmProviderError("OpenRouter returned an empty completion");
    }

    let json: unknown;
    try {
      json = JSON.parse(content);
    } catch {
      throw new LlmSchemaError("Model did not return valid JSON");
    }

    const data = input.schema.safeParse(json);
    if (!data.success) {
      throw new LlmSchemaError("Model output failed schema validation");
    }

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
