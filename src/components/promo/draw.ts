/** Draws the poster and every video frame on a canvas. Browser only. */

export type PromoArt = {
  headline: string;
  quote: string;
  businessName: string;
  place: string;
  stars: number;
  byline: string;
  theme: Theme;
  photo: ImageBitmap | null;
  displayFont: string;
  bodyFont: string;
};

export type Theme = { id: string; label: string; from: string; to: string; ink: string; accent: string };

export const THEMES: readonly Theme[] = [
  { id: "blue", label: "Blue", from: "#2970f6", to: "#123a8f", ink: "#ffffff", accent: "#dce9ff" },
  { id: "warm", label: "Warm", from: "#7a2e12", to: "#2b0f06", ink: "#fff7ed", accent: "#fdba74" },
  { id: "green", label: "Green", from: "#0f4c3a", to: "#04211a", ink: "#f0fdf4", accent: "#86efac" },
  { id: "light", label: "Light", from: "#ffffff", to: "#e8edf8", ink: "#0b1a3a", accent: "#2970f6" },
];

export const POSTER = { width: 1080, height: 1350 } as const;
export const VIDEO = { width: 1080, height: 1920 } as const;
export const VIDEO_SECONDS = 10;

/** 0 to 1 as `t` moves from `start` over `length` seconds, easing out. */
function ease(t: number, start: number, length: number): number {
  const x = Math.min(1, Math.max(0, (t - start) / length));
  return 1 - (1 - x) ** 3;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const next = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(next).width <= maxWidth) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  return lines;
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? radius : radius * 0.45;
    ctx.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  ctx.closePath();
  ctx.fill();
}

/** One frame at `t` seconds. The poster is the finished frame: pass `VIDEO_SECONDS`. */
export function drawPromo(ctx: CanvasRenderingContext2D, art: PromoArt, t: number): void {
  const { width, height } = ctx.canvas;
  const { theme } = art;
  const middle = width / 2;

  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, theme.from);
  gradient.addColorStop(1, theme.to);
  ctx.globalAlpha = 1;
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  if (art.photo) {
    // Fill the frame and zoom in slowly; the theme colour on top keeps the words readable.
    const scale = Math.max(width / art.photo.width, height / art.photo.height) * (1 + 0.08 * (t / VIDEO_SECONDS));
    const w = art.photo.width * scale;
    const h = art.photo.height * scale;
    ctx.drawImage(art.photo, (width - w) / 2, (height - h) / 2, w, h);
    ctx.globalAlpha = 0.74;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.textAlign = "center";
  const rise = (amount: number) => (1 - amount) * 40;

  const headline = ease(t, 0.2, 0.8);
  ctx.globalAlpha = headline;
  ctx.fillStyle = theme.accent;
  ctx.font = `800 58px ${art.displayFont}`;
  wrap(ctx, art.headline.toUpperCase(), width - 160).forEach((line, i) => ctx.fillText(line, middle, height * 0.14 + i * 68 + rise(headline)));

  ctx.fillStyle = "#fbbf24";
  for (let i = 0; i < art.stars; i += 1) {
    const shown = ease(t, 1 + i * 0.25, 0.4);
    ctx.globalAlpha = shown;
    star(ctx, middle + (i - (art.stars - 1) / 2) * 100, height * 0.29, 40 * shown);
  }

  // The quote appears word by word, sized down until it fits.
  let size = 76;
  let lines: string[] = [];
  do {
    ctx.font = `600 ${size}px ${art.bodyFont}`;
    lines = wrap(ctx, `“${art.quote}”`, width - 180);
    size -= 4;
  } while (lines.length * (size + 4) * 1.3 > height * 0.34 && size > 36);
  const lineHeight = (size + 4) * 1.3;
  let y = height * 0.52 - ((lines.length - 1) * lineHeight) / 2;
  const total = art.quote.split(/\s+/).length;
  let word = 0;
  ctx.textAlign = "left";
  ctx.fillStyle = theme.ink;
  for (const line of lines) {
    let x = middle - ctx.measureText(line).width / 2;
    for (const part of line.split(" ")) {
      ctx.globalAlpha = ease(t, 2.4 + (word / total) * 3.2, 0.35);
      ctx.fillText(part, x, y);
      x += ctx.measureText(`${part} `).width;
      word += 1;
    }
    y += lineHeight;
  }

  ctx.textAlign = "center";
  const by = ease(t, 6, 0.6);
  ctx.globalAlpha = by * 0.75;
  ctx.font = `500 36px ${art.bodyFont}`;
  ctx.fillText(art.byline, middle, height * 0.73 + rise(by));

  const end = ease(t, 7, 0.8);
  ctx.globalAlpha = end;
  ctx.fillStyle = theme.accent;
  ctx.fillRect(middle - 60, height * 0.78, 120, 6);
  ctx.fillStyle = theme.ink;
  ctx.font = `800 64px ${art.displayFont}`;
  const name = wrap(ctx, art.businessName.toUpperCase(), width - 160);
  name.forEach((line, i) => ctx.fillText(line, middle, height * 0.845 + i * 72 + rise(end)));
  ctx.font = `500 38px ${art.bodyFont}`;
  ctx.fillText(art.place, middle, height * 0.845 + name.length * 72 + 4 + rise(end));
  ctx.globalAlpha = 1;
}
