/**
 * Refuses to run the smoke suite without a target. A silent default (such as
 * localhost) would let a deploy hook report "green" without testing the thing
 * that was deployed.
 */
export default function globalSetup(): void {
  const raw = process.env.SMOKE_BASE_URL?.trim();
  if (!raw) {
    throw new Error(
      "SMOKE_BASE_URL is not set. Run e.g. SMOKE_BASE_URL=https://app.example.com npm run test:smoke"
    );
  }
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("bad protocol");
  } catch {
    throw new Error(`SMOKE_BASE_URL is not a valid http(s) URL: ${raw}`);
  }
}
