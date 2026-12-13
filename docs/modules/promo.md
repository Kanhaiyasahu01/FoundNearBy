# Review posters and videos

**Purpose:** turn a 4 or 5 star review into a poster (PNG) and a 10 second vertical video to share.

**Code:** `src/server/promo/`, `src/components/promo/`, pages `/reviews/promo` and `/reviews/promo/[promoId]`.

- **Words:** The app's free model (override with `PROMO_MODEL`) writes the headline and caption and picks a line. Only the
  review text, business name and category are sent. The quote must be a line of the review; claims such as "best" or
  numbers are replaced by the template. If the model fails or is rate limited, the template is used.
- **Pictures:** drawn on a canvas in the owner's browser and recorded with `MediaRecorder`; the tune is generated in
  code. Nothing is uploaded or stored except the words (`Promo`, one per review).
- **Limits:** MP4 where the browser can write it, otherwise WebM. The tab must stay visible while recording.
- **Suggestion:** Home offers the newest good review from the last 14 days until something is made from it;
  switch `Business.promoSuggestions`, on by default.
- **Plan:** one review free, then Essentials (only when billing is on).
- **Privacy:** health and legal businesses must tick that the customer agreed, and cannot show the reviewer's name.
  This is not legal advice; professional advertising rules may forbid testimonials altogether.
