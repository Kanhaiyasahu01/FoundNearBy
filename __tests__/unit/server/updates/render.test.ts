import { buildUpdate, type UpdateInput } from "@/server/updates/model";
import { esc, renderHtml, renderText, renderUpdate, safeUrl } from "@/server/updates/render";

const base: UpdateInput = {
  kind: "weekly",
  businessName: "Green Leaf Center",
  periodLabel: "16 to 22 Nov 2026",
  listingVerified: true,
  done: { replies: 1, posts: 0, photos: 0, profile: 0 },
  waitingForOwner: 1,
  performance: { calls: { value: 3, previous: 1 }, directions: { value: 2, previous: 2 }, websiteClicks: { value: 0, previous: 0 } },
  reviews: null,
  score: null,
  phrases: null,
  urls: { open: "https://app.example.com/actions", reports: "https://app.example.com/tools/reports", verify: "https://business.google.com/locations" },
};
const options = { businessName: "Green Leaf Center", unsubscribeUrl: "https://app.example.com/unsubscribe?token=abc", preview: false };

describe("escaping: customer and business text can never break the email", () => {
  it("escapes the characters that matter, and only passes http and https links", () => {
    expect(esc(`<b onclick="x">Tom & 'Jerry'</b>`)).toBe("&lt;b onclick=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/b&gt;");
    expect(safeUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeUrl("javascript:alert(1)")).toBe("#");
    expect(safeUrl("data:text/html,<script>")).toBe("#");
    expect(safeUrl("not a url")).toBe("#");
  });

  it("escapes a hostile business name and search phrase in the HTML, and leaves no live tag", () => {
    const view = buildUpdate({
      ...base,
      kind: "monthly",
      businessName: `Evil <script>alert(1)</script> & Co`,
      phrases: [{ keyword: `"><img src=x onerror=alert(1)>`, label: "5 people" }],
    });
    const html = renderHtml(view, { ...options, businessName: `Evil <script>alert(1)</script> & Co` });
    expect(html).not.toMatch(/<script>alert/);
    expect(html).not.toMatch(/<img src=x/);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("&quot;&gt;&lt;img src=x onerror=alert(1)&gt;");
  });

  it("does not put a javascript link on the button", () => {
    const view = buildUpdate({ ...base, urls: { ...base.urls, open: "javascript:alert(1)" } });
    expect(renderHtml(view, options)).toContain('href="#"');
  });
});

describe("the email: HTML and plain text", () => {
  const view = buildUpdate(base);

  it("draws the headline, the sections, the button and the stop link", () => {
    const html = renderHtml(view, options);
    expect(html).toContain("Your week on Google");
    expect(html).toContain("What FoundNearBy did");
    expect(html).toContain("Replied to 1 review");
    expect(html).toContain("How customers found you");
    expect(html).toContain("Open FoundNearBy to approve");
    expect(html).toContain('href="https://app.example.com/unsubscribe?token=abc"');
    expect(html).toContain("Sent by FoundNearBy for Green Leaf Center.");
    expect(html).toContain('lang="en"');
  });

  it("is built from tables and inline styles only, with no scripts or stylesheet links", () => {
    const html = renderHtml(view, options);
    expect(html).toContain("<table");
    expect(html).not.toMatch(/<script|<link |<style/i);
  });

  it("a preview says nothing was sent and carries no stop link", () => {
    const html = renderHtml(view, { ...options, unsubscribeUrl: null, preview: true });
    expect(html).toContain("This is a preview inside FoundNearBy. Nothing was sent.");
    expect(html).not.toContain("Stop these emails");
  });

  it("has a plain-text twin with the same content", () => {
    const text = renderText(view, options);
    expect(text).toContain("Your week on Google");
    expect(text).toContain("- Replied to 1 review");
    expect(text).toContain("- Phone calls: 3 (up 2 on the week before)");
    expect(text).toContain("Open FoundNearBy to approve: https://app.example.com/actions");
    expect(text).toContain("Stop these emails: https://app.example.com/unsubscribe?token=abc");
  });

  it("renderUpdate returns the subject, the HTML and the text together", () => {
    const rendered = renderUpdate(view, options);
    expect(rendered.subject).toBe(view.subject);
    expect(rendered.html).toContain("<html");
    expect(rendered.text.length).toBeGreaterThan(50);
  });
});
