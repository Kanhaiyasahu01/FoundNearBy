# 0022. Class-based dark mode with fixed brand surfaces

Status: Accepted
Date: 2026-11-18

## Context

Owners use FoundNearBy on phones, often at night. The design tokens already had a
Tailwind `dark` variant hook, but no `.dark` palette, no persistence, and many
surfaces used hardcoded `bg-white` / `bg-ink`.

## Decision

1. Use **`next-themes`** with `attribute="class"` on `<html>`, default
   **`system`**, so OS preference works until the owner picks Light or Dark.
2. Keep **`--brand` / `--brand-soft`** fixed (forest green) for intentional dark
   surfaces: hero banners, primary CTAs, avatars, marketing footers.
3. Invert the writing metaphor in `.dark`: `--paper` / `--ink` / `--card` /
   `--line` / sidebar tokens become a near-black shell (`#090a09`) with only a
   slight green bias and elevated cards — not a green wash, not pure `#000`.
4. Map former `bg-white` surfaces to **`bg-card`** and brand fills from
   `bg-ink` to **`bg-brand`** so body text (`text-ink`) can flip safely.
5. Expose controls in the app/marketing header (compact cycle) and Account
   (segmented System / Light / Dark).

## Options considered

- `prefers-color-scheme` only (no user override) — rejected; owners expect a
  switch.
- Invert `--ink` without a separate `--brand` — rejected; home hero and CTAs
  would become light surfaces.
- Pure `#000` canvas — rejected; slightly harsh on OLED; prefer near-black with
  a whisper of green (`#090a09`).
- Strong green-tinted charcoal — rejected; reads as “green mode,” not standard
  product dark.

## Consequences

- ThemeProvider is a client leaf under the server root layout;
  `suppressHydrationWarning` on `<html>` avoids flash mismatches.
- New intentional dark CTAs/banners must use `bg-brand`, not `bg-ink`.
- Card-like panels use `bg-card` (or semantic tokens), not `bg-white`.
