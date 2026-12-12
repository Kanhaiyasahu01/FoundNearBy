import type { UpdateRow, UpdateSection, UpdateView } from "@/server/updates/model";

/**
 * Draw an update as an email: HTML with inline styles and tables (mail apps ignore stylesheets and most
 * modern CSS) and a plain-text twin. Every piece of text is escaped, because business names, reviewer
 * names and search phrases come from people. Pure.
 */

const INK = "#1b55cc";
const MUTED = "#54617f";
const LINE = "#dde3f3";
const LIME = "#dce9ff";
const PAPER = "#f5f7fd";
const GOOD = "#1d7a3e";
const BAD = "#b3261e";
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Escape text for HTML (text and attribute values). */
export function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A link target we are willing to put in an email: http or https only. */
export function safeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "#";
  } catch {
    return "#";
  }
}

/** What the renderer needs beyond the update itself. */
export type RenderOptions = {
  /** The business the update is for, shown in the footer. */
  businessName: string;
  /** The one-click-safe page that switches these emails off; omitted in a preview. */
  unsubscribeUrl: string | null;
  /** True for the in-app preview: the footer says nothing was sent. */
  preview: boolean;
};

function rowHtml(row: UpdateRow): string {
  const color = row.change?.tone === "up" ? GOOD : row.change?.tone === "down" ? BAD : MUTED;
  return `<tr>
<td style="padding:10px 0;border-bottom:1px solid ${LINE};font:15px ${FONT};color:${INK};">${esc(row.label)}${
    row.change ? `<div style="font:12px ${FONT};color:${color};margin-top:2px;">${esc(row.change.text)}</div>` : ""
  }</td>
<td align="right" style="padding:10px 0;border-bottom:1px solid ${LINE};font:600 17px ${FONT};color:${INK};white-space:nowrap;">${esc(row.value)}</td>
</tr>`;
}

function sectionHtml(section: UpdateSection): string {
  const title = `<h2 style="margin:28px 0 8px;font:600 16px ${FONT};color:${INK};">${esc(section.title)}</h2>`;
  if (section.type === "text") {
    return `${title}<p style="margin:0;font:15px/1.55 ${FONT};color:${INK};">${esc(section.text)}</p>`;
  }
  if (section.type === "list") {
    const items = section.items
      .map((item) => `<li style="margin:0 0 6px;font:15px/1.5 ${FONT};color:${INK};">${esc(item)}</li>`)
      .join("");
    return `${title}<ul style="margin:0;padding:0 0 0 20px;">${items}</ul>${
      section.note ? `<p style="margin:8px 0 0;font:13px/1.5 ${FONT};color:${MUTED};">${esc(section.note)}</p>` : ""
    }`;
  }
  return `${title}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${section.rows
    .map(rowHtml)
    .join("")}</table>${
    section.note ? `<p style="margin:8px 0 0;font:13px/1.5 ${FONT};color:${MUTED};">${esc(section.note)}</p>` : ""
  }`;
}

/** The email as HTML. */
export function renderHtml(view: UpdateView, options: RenderOptions): string {
  const footerLines = [
    options.preview
      ? "This is a preview inside FoundNearBy. Nothing was sent."
      : `Sent by FoundNearBy for ${options.businessName}.`,
    ...(options.unsubscribeUrl ? [`<a href="${esc(safeUrl(options.unsubscribeUrl))}" style="color:${MUTED};">Stop these emails</a>`] : []),
  ].map((line, index) => (index === 0 ? esc(line) : line));
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(view.subject)}</title></head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(view.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${LINE};border-radius:16px;"><tr><td style="padding:28px 24px;">
<p style="margin:0 0 18px;font:600 14px ${FONT};color:${INK};"><span style="background:${LIME};padding:3px 9px;border-radius:999px;">FoundNearBy</span></p>
<h1 style="margin:0 0 6px;font:600 24px/1.2 ${FONT};color:${INK};">${esc(view.headline)}</h1>
<p style="margin:0;font:14px ${FONT};color:${MUTED};">${esc(view.intro)}</p>
${view.sections.map(sectionHtml).join("\n")}
<p style="margin:28px 0 0;"><a href="${esc(safeUrl(view.cta.url))}" style="display:inline-block;background:${INK};color:#ffffff;text-decoration:none;font:600 15px ${FONT};padding:13px 22px;border-radius:999px;">${esc(view.cta.label)}</a></p>
<p style="margin:28px 0 0;padding-top:16px;border-top:1px solid ${LINE};font:12px/1.6 ${FONT};color:${MUTED};">${footerLines.join("<br>")}</p>
</td></tr></table>
</td></tr></table>
</body></html>`;
}

function rowText(row: UpdateRow): string {
  return `- ${row.label}: ${row.value}${row.change ? ` (${row.change.text})` : ""}`;
}

/** The email as plain text, for mail apps that do not show HTML. */
export function renderText(view: UpdateView, options: RenderOptions): string {
  const parts: string[] = [view.headline, view.intro, ""];
  for (const section of view.sections) {
    parts.push(section.title.toUpperCase());
    if (section.type === "text") parts.push(section.text);
    else if (section.type === "list") {
      parts.push(...section.items.map((item) => `- ${item}`));
      if (section.note) parts.push(section.note);
    } else {
      parts.push(...section.rows.map(rowText));
      if (section.note) parts.push(section.note);
    }
    parts.push("");
  }
  parts.push(`${view.cta.label}: ${view.cta.url}`, "");
  parts.push(options.preview ? "This is a preview inside FoundNearBy. Nothing was sent." : `Sent by FoundNearBy for ${options.businessName}.`);
  if (options.unsubscribeUrl) parts.push(`Stop these emails: ${options.unsubscribeUrl}`);
  return parts.join("\n");
}

/** Subject, HTML and text together. */
export function renderUpdate(view: UpdateView, options: RenderOptions): { subject: string; html: string; text: string } {
  return { subject: view.subject, html: renderHtml(view, options), text: renderText(view, options) };
}
