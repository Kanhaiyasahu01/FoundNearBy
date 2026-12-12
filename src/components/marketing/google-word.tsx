/** The letters of the word "Google" and the colour each takes. Plain text only: no logo is used. */
const GOOGLE_LETTERS = [
  ["G", "#4285F4"],
  ["o", "#EA4335"],
  ["o", "#FBBC05"],
  ["g", "#4285F4"],
  ["l", "#34A853"],
  ["e", "#EA4335"],
] as const;

/** "Google" in its four colours. */
export function GoogleWord() {
  return (
    <span className="google-word">
      {GOOGLE_LETTERS.map(([letter, color], index) => (
        <span key={`${letter}-${index}`} style={{ color }}>
          {letter}
        </span>
      ))}
    </span>
  );
}
