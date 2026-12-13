# 0049: Gemini API first, OpenRouter as fallback

**Status:** accepted, 2026-12-13. Amends [ADR 0007](0007-llm-gateway-openrouter.md).

**Decision:** the gateway calls Google's Gemini API (OpenAI-compatible endpoint) when `GEMINI_API_KEY` is set, then the
OpenRouter chain. It is still the only path to a model. Either key alone turns the AI on.

**Why:** free OpenRouter models are often rate limited and share one daily limit; a second provider has its own.

**Consequence:** free tiers of both may use prompts (review text) to improve their models. Use paid tiers before real
customers.
