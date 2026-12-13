/**
 * Turns the Flow pictures into the hero's scenes. Give four pictures in story order:
 *   node scripts/hero-frames.mjs assets/frame-samples/frame{1,2,3,4}.png
 * For each it writes the two WebP files the page serves as they are (public/hero-frames/): wide screens and phones.
 * Never enlarges a picture.
 */
import { mkdir, stat } from "node:fs/promises";
import sharp from "sharp";

const files = process.argv.slice(2);
if (files.length !== 4) {
  console.error("Give four pictures, in story order.");
  process.exit(1);
}

const OUTPUTS = [
  { path: (n) => `public/hero-frames/${n}.webp`, width: 2560, webp: { quality: 90, effort: 6, smartSubsample: true } },
  { path: (n) => `public/hero-frames/${n}-small.webp`, width: 1280, webp: { quality: 88, effort: 6, smartSubsample: true } },
];

await mkdir("public/hero-frames", { recursive: true });

for (const [i, file] of files.entries()) {
  for (const output of OUTPUTS) {
    const out = output.path(i + 1);
    const picture = sharp(file);
    picture.resize({ width: output.width, withoutEnlargement: true });
    await picture.webp(output.webp).toFile(out);
    console.log(out, `${Math.round((await stat(out)).size / 1024)} KB`);
  }
}
