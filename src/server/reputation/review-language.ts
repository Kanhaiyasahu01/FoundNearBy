/**
 * Which language a review is written in, worked out in code so the reply can be asked for by name and then checked.
 * Scripts are certain; Hinglish (Hindi in English letters) and Marathi are told apart by common words. Pure.
 */

/** Scripts that tell the language apart on their own, with the first and last code point of each block. */
const SCRIPTS = [
  { script: "Devanagari", language: "Hindi", from: 0x0900, to: 0x097f },
  { script: "Bengali", language: "Bengali", from: 0x0980, to: 0x09ff },
  { script: "Gurmukhi", language: "Punjabi", from: 0x0a00, to: 0x0a7f },
  { script: "Gujarati", language: "Gujarati", from: 0x0a80, to: 0x0aff },
  { script: "Odia", language: "Odia", from: 0x0b00, to: 0x0b7f },
  { script: "Tamil", language: "Tamil", from: 0x0b80, to: 0x0bff },
  { script: "Telugu", language: "Telugu", from: 0x0c00, to: 0x0c7f },
  { script: "Kannada", language: "Kannada", from: 0x0c80, to: 0x0cff },
  { script: "Malayalam", language: "Malayalam", from: 0x0d00, to: 0x0d7f },
  { script: "Arabic", language: "Urdu", from: 0x0600, to: 0x06ff },
] as const;

const HINGLISH_WORDS = new Set(
  (
    "hai hain tha thi nahi nahin bahut bohot bahot accha acha achha achhi acchi kuch bhi aur mein mera meri hum aap aapka " +
    "kiya gaya gayi hua hui karna karne raha rahi liye wala wali sab koi kyun kya lekin magar bilkul zyada jyada thoda"
  ).split(" ")
);

const MARATHI_WORDS = ["आहे", "आहेत", "खूप", "नाही", "झाले", "झाली", "झाला", "आणि", "मिळाली", "मिळाले", "केले", "छान"];

export type ReviewLanguage = {
  /** Plain name, such as "Tamil" or "Hinglish"; "English" when nothing says otherwise. */
  name: string;
  /** The script a reply must be written in: "Latin" for English and Hinglish. */
  script: (typeof SCRIPTS)[number]["script"] | "Latin";
};

/**
 * The customer's own words. Google sends non-English reviews with its translation attached, as
 * "(Translated by Google) ... (Original) ..." or "... (Translated by Google) ...".
 */
export function originalReviewText(comment: string): string {
  const original = comment.split(/\(Original\)/i)[1];
  if (original?.trim()) return original.trim();
  const before = comment.split(/\(Translated by Google\)/i)[0];
  return before?.trim() ? before.trim() : comment.trim();
}

/** The script most of the letters are in. */
function mainScript(text: string): ReviewLanguage["script"] {
  const counts = new Map<ReviewLanguage["script"], number>();
  for (const letter of text.match(/\p{L}/gu) ?? []) {
    const code = letter.codePointAt(0) ?? 0;
    const script = SCRIPTS.find((s) => code >= s.from && code <= s.to)?.script ?? "Latin";
    counts.set(script, (counts.get(script) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Latin";
}

/** The language of a piece of writing. */
export function detectLanguage(text: string): ReviewLanguage {
  const script = mainScript(text);
  if (script === "Latin") {
    const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
    const hits = [...words].filter((word) => HINGLISH_WORDS.has(word)).length;
    return { name: hits >= 2 ? "Hinglish" : "English", script };
  }
  if (script === "Devanagari" && MARATHI_WORDS.some((word) => text.includes(word))) return { name: "Marathi", script };
  return { name: SCRIPTS.find((s) => s.script === script)?.language ?? "English", script };
}

/** True when `reply` is not written the way the review's language needs. */
export function replyInWrongLanguage(review: ReviewLanguage, reply: string): boolean {
  const written = detectLanguage(reply);
  if (written.script !== review.script) return true;
  return review.name === "Hinglish" && written.name !== "Hinglish";
}

/** The instruction line naming the language to write in. */
export function languageInstruction(language: ReviewLanguage): string {
  if (language.name === "Hinglish") {
    return "This review is in Hinglish. Write the whole reply in Hinglish: Hindi words in English letters, never in Devanagari and never in plain English.";
  }
  if (language.name === "English") return "This review is in English letters. Reply in the language it is written in.";
  return `This review is in ${language.name}. Write the whole reply in ${language.name}, in ${language.script} script, never in English.`;
}
