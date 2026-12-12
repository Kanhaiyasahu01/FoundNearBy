import type { ReactNode } from "react";
import { AppShell } from "@/components/app/app-shell";

/**
 * Persistent signed-in chrome (sidebar + top bar + bottom tabs).
 * Lives in a route-group layout so tab navigations only swap `{children}` —
 * the shell does not remount or flash a full-page skeleton.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
