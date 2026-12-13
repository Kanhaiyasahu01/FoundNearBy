import {
  detectLanguage,
  originalReviewText,
  replyInWrongLanguage,
} from "@/server/reputation/review-language";

describe("review language", () => {
  it.each([
    ["डॉक्टर साहब बहुत अच्छे हैं", "Hindi"],
    ["खूप छान सेवा मिळाली", "Marathi"],
    ["சுத்தமான மருத்துவமனை", "Tamil"],
    ["বিল অনেক বেশি নেওয়া হয়েছে", "Bengali"],
    ["મારા બાળકની ખૂબ સારી સારવાર થઈ", "Gujarati"],
    ["Bahut der tak wait karna pada, staff ne kuch bataya nahi", "Hinglish"],
    ["Very gentle with my daughter, clean clinic", "English"],
    ["", "English"],
  ])("reads %s as %s", (text, name) => {
    expect(detectLanguage(text).name).toBe(name);
  });

  it("keeps the customer's own words from Google's translated form, either way round", () => {
    expect(originalReviewText("(Translated by Google) Good.\n\n(Original)\nબહુ સારું")).toBe("બહુ સારું");
    expect(originalReviewText("बहुत अच्छा\n\n(Translated by Google)\nVery good")).toBe("बहुत अच्छा");
    expect(originalReviewText("Very good")).toBe("Very good");
  });

  it("says when a reply is not in the review's language", () => {
    const tamil = detectLanguage("சுத்தமான மருத்துவமனை");
    expect(replyInWrongLanguage(tamil, "Thank you for your feedback.")).toBe(true);
    expect(replyInWrongLanguage(tamil, "உங்கள் கருத்துக்கு நன்றி, Asha.")).toBe(false);
    const hinglish = detectLanguage("Bahut der tak wait karna pada");
    expect(replyInWrongLanguage(hinglish, "Thank you for sharing your feedback.")).toBe(true);
    expect(replyInWrongLanguage(hinglish, "Aapka bahut shukriya, hum wait kam karne par kaam kar rahe hain.")).toBe(false);
  });
});
