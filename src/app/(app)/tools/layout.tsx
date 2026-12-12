import type { ReactNode } from "react";
import { ToolsShell } from "@/components/tools/tools-shell";

/**
 * Tools section layout: App Router outlet for `/tools/*`.
 * Nested nav is in the desktop app sidebar (not duplicated here).
 * Never `"use client"`.
 */
export default function ToolsLayout({ children }: { children: ReactNode }) {
  return <ToolsShell>{children}</ToolsShell>;
}
