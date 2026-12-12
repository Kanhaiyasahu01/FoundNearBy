import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Every kind of report, in one list. Add a report here and it appears on every reports screen; each
 * screen only passes which one is open.
 */
export const REPORT_KINDS = [
  { id: "activity", label: "What we did", href: "/tools/reports" },
  { id: "weekly", label: "Weekly update", href: "/tools/updates?kind=weekly" },
  { id: "monthly", label: "Monthly report", href: "/tools/updates?kind=monthly" },
  { id: "maps", label: "Maps ranking", href: "/tools/maps" },
] as const;

export type ReportKindId = (typeof REPORT_KINDS)[number]["id"];

/** The tab strip shared by the reports screens, so moving between them is one tap. */
export function ReportsNav({ active }: { active: ReportKindId }) {
  return (
    <nav aria-label="Reports" className="-mx-4 mt-4 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
      <ul className="flex w-max gap-2">
        {REPORT_KINDS.map((kind) => (
          <li key={kind.id}>
            <Link
              href={kind.href}
              aria-current={kind.id === active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition active:scale-95",
                kind.id === active
                  ? "border-transparent bg-lime text-accent-ink"
                  : "border-line bg-card text-ink"
              )}
            >
              {kind.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
