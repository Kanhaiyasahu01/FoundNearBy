import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

const tones = {
  lime: { pill: "bg-lime text-brand hover:bg-lime/90", dot: "bg-brand text-lime" },
  forest: { pill: "bg-brand text-white hover:bg-brand-soft", dot: "bg-lime text-brand" },
  outline: { pill: "border border-white/25 text-white hover:bg-white/10", dot: "bg-white/15 text-white" },
} as const;

/** The marketing button: a pill with its arrow in a circle. */
export function PillLink({
  href,
  tone = "lime",
  className,
  children,
}: {
  href: string;
  tone?: keyof typeof tones;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex min-h-14 items-center justify-between gap-4 rounded-full py-1.5 pr-1.5 pl-6 text-sm font-semibold transition active:scale-[0.98]",
        tones[tone].pill,
        className
      )}
    >
      {children}
      <span aria-hidden className={cn("grid size-11 shrink-0 place-items-center rounded-full transition group-hover:translate-x-0.5", tones[tone].dot)}>
        <ArrowRightIcon className="size-4" />
      </span>
    </Link>
  );
}
