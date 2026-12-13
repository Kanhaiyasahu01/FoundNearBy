import {
  DEFAULT_OPENROUTER_BASE_URL,
  DEFAULT_FALLBACK_MODELS,
  DEFAULT_OPENROUTER_MODEL,
  isLlmConfigured,
  readOpenRouterConfig,
} from "@/server/llm/config";

describe("readOpenRouterConfig", () => {
  it("fails closed when the API key is missing", () => {
    expect(readOpenRouterConfig({})).toBeNull();
    expect(isLlmConfigured({})).toBe(false);
  });

  it("rejects non-https base URLs", () => {
    expect(
      readOpenRouterConfig({
        OPENROUTER_API_KEY: "sk-or-test",
        OPENROUTER_BASE_URL: "http://openrouter.ai/api/v1",
      })
    ).toBeNull();
  });

  it("rejects absurd timeouts", () => {
    expect(
      readOpenRouterConfig({
        OPENROUTER_API_KEY: "sk-or-test",
        OPENROUTER_TIMEOUT_MS: "50",
      })
    ).toBeNull();
  });

  it("applies safe defaults when only the key is set", () => {
    expect(
      readOpenRouterConfig({ OPENROUTER_API_KEY: "sk-or-test" })
    ).toEqual({
      apiKey: "sk-or-test",
      baseUrl: DEFAULT_OPENROUTER_BASE_URL,
      model: DEFAULT_OPENROUTER_MODEL,
      fallbackModels: DEFAULT_FALLBACK_MODELS,
      timeoutMs: 60_000,
      // The default GLM flash is a "thinking" model: measured 19 to 30 s with thinking, 3 s without.
      reasoning: "default",
      // No dailyCallLimit: there is no AI limit unless the owner sets one.
    });
    expect(isLlmConfigured({ OPENROUTER_API_KEY: "sk-or-test" })).toBe(true);
  });

  describe("OPENROUTER_DAILY_CALL_LIMIT", () => {
    const key = { OPENROUTER_API_KEY: "sk-or-test" };

    it("has NO limit by default (owner, 2026-11-26: no limit while testing)", () => {
      const config = readOpenRouterConfig(key);
      expect(config).not.toBeNull();
      expect(config?.dailyCallLimit).toBeUndefined();
      expect(config).not.toHaveProperty("dailyCallLimit");
    });

    it("takes a whole number from 1 to 100000 when the owner sets one", () => {
      expect(readOpenRouterConfig({ ...key, OPENROUTER_DAILY_CALL_LIMIT: " 25 " })?.dailyCallLimit).toBe(25);
      expect(readOpenRouterConfig({ ...key, OPENROUTER_DAILY_CALL_LIMIT: "100000" })?.dailyCallLimit).toBe(100_000);
    });

    it("means no limit for 0 or anything unreadable: a typo can never block the AI", () => {
      for (const bad of ["0", "-5", "100001", "10.5", "abc", ""]) {
        const config = readOpenRouterConfig({ ...key, OPENROUTER_DAILY_CALL_LIMIT: bad });
        expect(config).not.toBeNull();
        expect(config?.dailyCallLimit).toBeUndefined();
      }
    });
  });

  describe("OPENROUTER_REQUIRE_PARAMETERS", () => {
    const key = { OPENROUTER_API_KEY: "sk-or-test" };

    it("is off by default (it routed every call to a provider that stalled) and only 'on' turns it on", () => {
      expect(readOpenRouterConfig(key)).not.toHaveProperty("requireParameters");
      expect(readOpenRouterConfig({ ...key, OPENROUTER_REQUIRE_PARAMETERS: "off" })).not.toHaveProperty("requireParameters");
      expect(readOpenRouterConfig({ ...key, OPENROUTER_REQUIRE_PARAMETERS: " ON " })?.requireParameters).toBe(true);
    });
  });

  describe("reasoning", () => {
    const key = { OPENROUTER_API_KEY: "sk-or-test" };

    it("is off for the GLM models by default and left to the model for any other", () => {
      expect(readOpenRouterConfig({ ...key, OPENROUTER_MODEL: "z-ai/glm-4.6" })?.reasoning).toBe("off");
      expect(readOpenRouterConfig({ ...key, OPENROUTER_MODEL: "openai/gpt-4o-mini" })?.reasoning).toBe("default");
    });

    it("OPENROUTER_REASONING decides either way, ignoring case and spaces", () => {
      expect(readOpenRouterConfig({ ...key, OPENROUTER_REASONING: " Default " })?.reasoning).toBe("default");
      expect(readOpenRouterConfig({ ...key, OPENROUTER_MODEL: "openai/gpt-4o-mini", OPENROUTER_REASONING: "OFF" })?.reasoning).toBe("off");
    });

    it("ignores a value it does not know", () => {
      expect(readOpenRouterConfig({ ...key, OPENROUTER_MODEL: "z-ai/glm-4.6", OPENROUTER_REASONING: "maybe" })?.reasoning).toBe("off");
    });
  });
});
