import {
  DEFAULT_WEBSITE_SUGGESTIONS,
  parseWebsiteSuggestions,
  parseWebsiteSuggestionsForm,
} from "@/server/website/settings-model";
import { canUseWebsiteTool } from "@/server/website/tool-policy";
import {
  WEBSITE_INSTRUCTIONS_MAX,
  cleanInstructions,
  websiteActionKey,
  websiteDevRunKey,
  websitePayloadSchema,
} from "@/server/website/payload";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("website suggestion settings", () => {
  it("is on with a 3 day wait by default, also for a business that never set it", () => {
    expect(DEFAULT_WEBSITE_SUGGESTIONS).toEqual({ enabled: true, delayDays: 3 });
    expect(parseWebsiteSuggestions(null)).toEqual({ enabled: true, delayDays: 3 });
    expect(parseWebsiteSuggestions({ enabled: false })).toEqual({ enabled: false, delayDays: 3 });
  });

  it("falls back to the defaults for anything unreadable, never a half-set value", () => {
    expect(parseWebsiteSuggestions("garbage")).toEqual({ enabled: true, delayDays: 3 });
    expect(parseWebsiteSuggestions({ enabled: true, delayDays: 4 })).toEqual({ enabled: true, delayDays: 3 });
  });

  it("reads the form and refuses a forged wait", () => {
    expect(parseWebsiteSuggestionsForm(form({ enabled: "on", delayDays: "5" }))).toEqual({
      ok: true,
      config: { enabled: true, delayDays: 5 },
    });
    expect(parseWebsiteSuggestionsForm(form({ delayDays: "2" }))).toEqual({
      ok: true,
      config: { enabled: false, delayDays: 2 },
    });
    expect(parseWebsiteSuggestionsForm(form({ enabled: "on", delayDays: "30" })).ok).toBe(false);
    expect(parseWebsiteSuggestionsForm(form({ enabled: "on" })).ok).toBe(false);
  });
});

describe("canUseWebsiteTool", () => {
  it("is on in development and test, off in production", () => {
    expect(canUseWebsiteTool({ NODE_ENV: "development" })).toBe(true);
    expect(canUseWebsiteTool({ NODE_ENV: "test" })).toBe(true);
    expect(canUseWebsiteTool({})).toBe(true);
    expect(canUseWebsiteTool({ NODE_ENV: "production" })).toBe(false);
  });

  it("can be forced either way by WEBSITE_TOOL, ignoring case and spaces", () => {
    expect(canUseWebsiteTool({ NODE_ENV: "production", WEBSITE_TOOL: " ON " })).toBe(true);
    expect(canUseWebsiteTool({ NODE_ENV: "development", WEBSITE_TOOL: "off" })).toBe(false);
  });

  it("ignores a value it does not know", () => {
    expect(canUseWebsiteTool({ NODE_ENV: "production", WEBSITE_TOOL: "yes" })).toBe(false);
    expect(canUseWebsiteTool({ NODE_ENV: "development", WEBSITE_TOOL: "maybe" })).toBe(true);
  });
});

describe("website action payload", () => {
  it("defaults the language and the context version", () => {
    expect(websitePayloadSchema.parse({ source: "agent" })).toEqual({
      source: "agent",
      language: "en",
      contextVersion: 1,
    });
  });

  it("refuses a source it does not know and a note over the limit", () => {
    expect(websitePayloadSchema.safeParse({ source: "robot" }).success).toBe(false);
    expect(
      websitePayloadSchema.safeParse({ source: "agent", instructions: "x".repeat(WEBSITE_INSTRUCTIONS_MAX + 1) }).success
    ).toBe(false);
  });

  it("cleans the owner's note: control characters and blank runs out, cut to the limit, empty is none", () => {
    expect(cleanInstructions("  Add\u0000 our\u0007   menu \t here ")).toBe("Add our menu here");
    expect(cleanInstructions("   ")).toBeUndefined();
    expect(cleanInstructions(42)).toBeUndefined();
    expect(cleanInstructions("y".repeat(900))).toHaveLength(WEBSITE_INSTRUCTIONS_MAX);
  });

  it("has one proposal key per business and a new key for every test run", () => {
    expect(websiteActionKey("b1")).toBe("website:generate:b1");
    expect(websiteDevRunKey("b1", "r1")).not.toBe(websiteDevRunKey("b1", "r2"));
    expect(websiteDevRunKey("b1", "r1")).not.toBe(websiteActionKey("b1"));
  });
});
