import type { Metadata, Viewport } from "next";
import { Archivo, Bricolage_Grotesque, Figtree } from "next/font/google";
import { ThemeProvider } from "@/components/theme/theme-provider";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  display: "swap",
});

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  display: "swap",
});

// Tall condensed capitals, for marketing headlines only (see `.poster`).
const archivo = Archivo({
  axes: ["wdth"],
  variable: "--font-archivo",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "FoundNearBy — Get found and chosen on Google",
  description:
    "Customers ask Google and AI where to go. FoundNearBy keeps your Google profile accurate, active and trusted, so you can rank higher and get chosen.",
};

/**
 * `viewportFit: "cover"` lets the app draw under the notch / home indicator so
 * the tab bar can pad itself with `env(safe-area-inset-*)`. Without it those
 * insets are always 0 on iOS. themeColor follows light/dark OS preference for
 * the browser chrome; class-based theme still owns in-app surfaces.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f6f1" },
    { media: "(prefers-color-scheme: dark)", color: "#090a09" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${figtree.variable} ${bricolage.variable} ${archivo.variable} h-full`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
