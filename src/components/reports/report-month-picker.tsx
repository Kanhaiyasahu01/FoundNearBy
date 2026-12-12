import Link from "next/link";
import { cn } from "@/lib/utils";
import type { ReportMonth } from "@/server/local-intel-app/report-months";

const BASE = "/tools/updates?kind=monthly";

/**
 * Past reports, the way a leading competitor's drop-down opens them: the latest first, then each earlier month. Links, not script, so it works
 * everywhere and the address can be shared. The current choice is marked for assistive technology as well as by colour.
 */
export function ReportMonthPicker({ months, selectedKey }: { months: readonly ReportMonth[]; selectedKey: string | null }) {
  if (months.length === 0) return null;
  return (
    <nav aria-label="Past reports" className="-mx-4 mt-4 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
      <ul className="flex w-max gap-2">
        <li>
          <PickerLink href={BASE} current={selectedKey === null}>
            Latest
          </PickerLink>
        </li>
        {months.map((month) => (
          <li key={month.key}>
            <PickerLink href={`${BASE}&month=${month.key}`} current={selectedKey === month.key}>
              {month.label}
            </PickerLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function PickerLink({ href, current, children }: { href: string; current: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition active:scale-95",
        current ? "border-transparent bg-brand text-lime" : "border-line bg-card text-ink",
      )}
    >
      {children}
    </Link>
  );
}
