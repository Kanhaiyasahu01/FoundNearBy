import type { ReactNode } from "react";
import { AppShell } from "@/components/app/app-shell";

/**
 * Focused flows (onboarding, etc.): logo + account only — no tabs / sidebar.
 */
export default function FocusedLayout({ children }: { children: ReactNode }) {
  return <AppShell variant="focused">{children}</AppShell>;
}
