# 0007. LLM Gateway via OpenRouter (only path to models)

Status: Accepted
Date: 2026-11-13

## Context

FoundNearBy needs agents (a leading competitor-class: agent-operated, owner-governed) that
draft review replies and later posts/copy. Models must be swappable, costed per
business, and never allowed to publish to Google without the action spine.

## Decision

1. **One gateway:** `src/server/llm/gateway.ts` is the only module that calls a
   model provider. Agents never import OpenRouter (or any SDK) directly.
2. **OpenRouter first:** OpenAI-compatible Chat Completions with structured
   `json_schema` output, Zod-validated again in process. Fail closed when
   `OPENROUTER_API_KEY` is missing.
3. **Audit tables:** every call writes `AgentRun` + `LlmCall` (tokens, model,
   outcome class names only — never raw prompts/completions in logs).
4. **No channel side effects from the LLM:** drafts become Actions;
   `GbpProvider` writes run only after owner approval.

## Options considered

| Option | Pros | Cons |
| --- | --- | --- |
| Direct OpenAI/Anthropic SDKs in agents | Familiar | Multiple keys; hard to budget; bypass risk |
| Vercel AI SDK inside gateway | Nice streaming/tools | Extra dep for draft-only v1 |
| **Thin OpenRouter fetch + Zod (chosen)** | One key, multi-model, small surface | We own retries/timeouts |

## Consequences

- Adding a model = env change (`OPENROUTER_MODEL`), not a new integration.
- Agents degrade when the key is unset (owner can still write replies).
- Langfuse / richer evals can wrap the same gateway later without rewriting agents.
