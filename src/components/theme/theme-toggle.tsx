"use client";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

const MODES = [
  { value: "system", label: "System", icon: MonitorIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
] as const;

type ThemeMode = (typeof MODES)[number]["value"];

type ThemeToggleProps = {
  /** `compact` = header icon; `segmented` = Account appearance card. */
  variant?: "compact" | "segmented";
  className?: string;
};

/** Client-only gate so theme icons/labels do not mismatch SSR HTML. */
function useIsClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
}

function isThemeMode(value: string | undefined): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

/**
 * Appearance control. Compact cycles system → light → dark for the top bar;
 * segmented shows all three options for Account settings.
 * Markup stays identical on server and first client paint; theme-dependent
 * bits only appear after mount (avoids hydration mismatch with next-themes).
 */
export function ThemeToggle({
  variant = "compact",
  className,
}: ThemeToggleProps) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const mounted = useIsClient();
  const current: ThemeMode = isThemeMode(theme) ? theme : "system";

  if (variant === "segmented") {
    return (
      <div
        role="group"
        aria-label="Appearance"
        className={cn(
          "grid grid-cols-3 gap-1 rounded-2xl border border-line bg-paper-deep/60 p-1",
          className
        )}
      >
        {MODES.map(({ value, label, icon: Icon }) => {
          const selected = mounted && current === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => setTheme(value)}
              className={cn(
                "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition active:scale-[0.98]",
                selected
                  ? "bg-card text-ink shadow-sm ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
                  : "text-brand-muted hover:text-ink"
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
    );
  }

  const CompactIcon = !mounted
    ? MonitorIcon
    : current === "system"
      ? MonitorIcon
      : resolvedTheme === "dark"
        ? MoonIcon
        : SunIcon;

  function cycleTheme() {
    const order: ThemeMode[] = ["system", "light", "dark"];
    const index = order.indexOf(current);
    setTheme(order[(index + 1) % order.length] ?? "system");
  }

  return (
    <button
      type="button"
      onClick={cycleTheme}
      aria-label="Change appearance"
      title={mounted ? `Theme: ${current}` : "Change appearance"}
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-full border border-line bg-card text-ink shadow-sm transition active:scale-95",
        className
      )}
    >
      <CompactIcon className="size-4" aria-hidden />
    </button>
  );
}
