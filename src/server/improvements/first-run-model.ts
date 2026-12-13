/**
 * Home's "Enable automation" card: one switch per automation. It is the first task after onboarding
 * and stays until the owner closes it, so flipping one switch does not take the others away. It needs
 * a listing that may use Google (verified) and a configured AI, so a switch can actually start
 * something. Pure.
 */
export function shouldShowFirstRun(input: {
  /** The owner closed the card for this business. */
  dismissed: boolean;
  /** The listing may use Google features (verified). */
  googleAllowed: boolean;
  /** The AI is configured. */
  aiOn: boolean;
}): boolean {
  return !input.dismissed && input.googleAllowed && input.aiOn;
}

/** The automations the owner can switch on or off. */
export const AUTOMATION_KEYS = ["replies", "promos", "posts", "improvements", "website"] as const;
export type AutomationKey = (typeof AUTOMATION_KEYS)[number];

export type AutomationSwitch = {
  /** `check` is the daily Google check, which has no off setting. */
  key: AutomationKey | "check";
  title: string;
  text: string;
  on: boolean;
};

/** The card's rows, in the order shown. Pure. */
export function buildAutomationSwitches(input: {
  repliesOn: boolean;
  /** Null when this Google connection cannot post. */
  postsOn: boolean | null;
  improvementsOn: boolean;
  websiteOn: boolean;
  promosOn: boolean;
}): AutomationSwitch[] {
  const posts: AutomationSwitch[] =
    input.postsOn === null
      ? []
      : [{ key: "posts", title: "Weekly Google posts", text: "Written every week. You approve each one.", on: input.postsOn }];
  return [
    {
      key: "replies",
      title: "Review replies",
      text: "4 and 5 star replies send by themselves. 1 to 3 star replies wait for your OK.",
      on: input.repliesOn,
    },
    {
      key: "promos",
      title: "Posters and videos",
      text: "Suggests one for a new 4 or 5 star review. Nothing is posted for you.",
      on: input.promosOn,
    },
    ...posts,
    {
      key: "improvements",
      title: "Profile improvements",
      text: "A better description, attributes and services. You approve each one.",
      on: input.improvementsOn,
    },
    {
      key: "website",
      title: "Website suggestion",
      text: "Offers a simple website if you have none. You approve it first.",
      on: input.websiteOn,
    },
    { key: "check", title: "Daily Google check", text: "Checks your profile and reviews. Always on.", on: true },
  ];
}
