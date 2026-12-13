import type { ReactNode } from "react";

type ToolsShellProps = {
  children: ReactNode;
};

/**
 * Tools outlet frame — `{children}` under `/tools` and `/tools/*`.
 * Every tool page under `/tools/*` is reached from the Tools hub (the middle tab), growth
 * tools first (ADR 0034).
 */
export function ToolsShell({ children }: ToolsShellProps) {
  return <div data-tools-outlet className="w-full min-w-0">{children}</div>;
}
