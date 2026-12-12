/**
 * Whether Home shows the "let FoundNearBy do your weekly work" card. It is a first-run choice: it
 * shows only while the owner has never saved either automation (nothing chosen yet), the listing
 * is allowed to use Google (verified), and the AI is on, so a tap can actually start something.
 * Once the owner taps either button, or saves either card on the Automation page, it is gone for
 * good. Pure.
 */
export function shouldShowFirstRun(input: {
  /** Auto posts settings were ever saved (the stored value is not null). */
  postsSaved: boolean;
  /** Profile improvements settings were ever saved. */
  improvementsSaved: boolean;
  /** The listing may use Google features (verified). */
  googleAllowed: boolean;
  /** The AI is configured. */
  aiOn: boolean;
}): boolean {
  return !input.postsSaved && !input.improvementsSaved && input.googleAllowed && input.aiOn;
}
