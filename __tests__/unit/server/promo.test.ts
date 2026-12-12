/** @jest-environment node */
import { checkedCopy, quoteOptions, templateCopy } from "@/server/promo/model";

const review = "Very gentle doctor. Explained everything before starting. Will come again!";

describe("promo words", () => {
  it("cuts quotes only from the review", () => {
    expect(quoteOptions(review)).toEqual(["Very gentle doctor.", "Explained everything before starting.", "Will come again!"]);
  });

  it("does not break a sentence at Dr.", () => {
    expect(quoteOptions("Dr. Mehta explained it well. Very clean.")).toEqual(["Dr. Mehta explained it well.", "Very clean."]);
  });

  it("refuses a quote the customer did not write and claims the owner cannot back", () => {
    const copy = checkedCopy(
      { headline: "The best dentist in town", quote: "Best clinic ever.", caption: "No 1 care, guaranteed." },
      "Bright Smile",
      review,
      "healthcare"
    );
    expect(copy).toEqual(templateCopy("Bright Smile", review));
  });

  it("keeps a safe draft", () => {
    const draft = { headline: "Care you can feel", quote: "Will come again!", caption: "Thank you for your kind words." };
    expect(checkedCopy(draft, "Bright Smile", review, "healthcare")).toEqual(draft);
  });
});
