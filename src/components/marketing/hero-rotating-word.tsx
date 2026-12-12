/**
 * The brand colours used to set each rotating word, as published by each company. They style plain
 * text only: no company logo or mark is used. Google's four logo colours are used for the letters of
 * "Google"; the plain word after it is Google's grey (see `.brand-grey` in globals.css).
 */
export const BRAND_COLORS = {
  googleBlue: "#4285F4",
  googleRed: "#EA4335",
  googleYellow: "#FBBC05",
  googleGreen: "#34A853",
  googleGrey: "#5F6368",
  /** ChatGPT's long-standing accent green. */
  chatgptGreen: "#10A37F",
  /** Claude's brand orange (Anthropic "clay"). */
  claudeOrange: "#D97757",
} as const;

/** The letters of the word "Google" and the colour each takes, in order. */
const GOOGLE_LETTERS = [
  ["G", BRAND_COLORS.googleBlue],
  ["o", BRAND_COLORS.googleRed],
  ["o", BRAND_COLORS.googleYellow],
  ["g", BRAND_COLORS.googleBlue],
  ["l", BRAND_COLORS.googleGreen],
  ["e", BRAND_COLORS.googleRed],
] as const;

/** "Google" in its four colours. */
function GoogleWord() {
  return (
    <>
      {GOOGLE_LETTERS.map(([letter, color], index) => (
        <span key={`${letter}-${index}`} style={{ color }}>
          {letter}
        </span>
      ))}
    </>
  );
}

/** What the rotation shows, in order. Each is one `.hero-word`; the CSS gives each its turn. */
export const HERO_WORDS = ["Google Search", "Google Maps", "ChatGPT", "Claude", "Google AI Mode"] as const;

/**
 * The words that swap in the hero headline. Decorative: the page gives screen readers the whole
 * sentence separately, so this is hidden from them. Each word carries its trailing comma so the
 * comma stays attached to the shorter words.
 */
export function HeroRotatingWord() {
  return (
    <span className="hero-words" aria-hidden="true">
      <span className="hero-word">
        <GoogleWord /> <span className="brand-grey">Search</span>,
      </span>
      <span className="hero-word">
        <GoogleWord /> <span className="brand-grey">Maps</span>,
      </span>
      <span className="hero-word" style={{ color: BRAND_COLORS.chatgptGreen }}>
        ChatGPT,
      </span>
      <span className="hero-word" style={{ color: BRAND_COLORS.claudeOrange }}>
        Claude,
      </span>
      <span className="hero-word">
        <GoogleWord /> <span className="brand-grey">AI Mode</span>,
      </span>
    </span>
  );
}
