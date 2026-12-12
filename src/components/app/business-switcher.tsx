import { Building2Icon, ChevronsUpDownIcon } from "lucide-react";
import Link from "next/link";
import { switchBusinessAction } from "@/server/business/actions";
import type { BusinessListItem } from "@/server/business/access";
import { getWorkspace } from "@/server/business/access";

/**
 * A leading competitor-style “overview for: …” control. Lists org businesses and switches the
 * active cookie. Own Suspense leaf so chrome stays fast.
 */
export async function BusinessSwitcher() {
  const workspace = await getWorkspace();
  if (!workspace?.business) return null;

  const active = workspace.business;
  const others = workspace.businesses.filter((b) => b.id !== active.id);

  if (workspace.businesses.length <= 1) {
    return (
      <Link
        href="/businesses"
        className="hidden min-h-11 max-w-[14rem] items-center gap-2 truncate rounded-full border border-line bg-card px-3 text-sm font-semibold text-ink md:inline-flex"
      >
        <Building2Icon className="size-4 shrink-0 text-brand-muted" />
        <span className="truncate">{active.name}</span>
      </Link>
    );
  }

  return (
    <details className="relative hidden md:block">
      <summary className="flex min-h-11 max-w-[16rem] cursor-pointer list-none items-center gap-2 truncate rounded-full border border-line bg-card px-3 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <Building2Icon className="size-4 shrink-0 text-brand-muted" />
        <span className="truncate">{active.name}</span>
        <ChevronsUpDownIcon className="ml-auto size-4 shrink-0 text-brand-muted" />
      </summary>
      <div className="absolute top-full right-0 z-50 mt-2 w-64 rounded-2xl border border-line bg-card p-2 shadow-lg">
        <p className="px-2 py-1 text-[11px] font-semibold tracking-wide text-brand-muted uppercase">
          Your businesses
        </p>
        <ul className="flex flex-col gap-1">
          {workspace.businesses.map((item) => (
            <li key={item.id}>
              {item.id === active.id ? (
                <span className="flex min-h-11 items-center rounded-xl bg-lime/40 px-3 text-sm font-semibold text-accent-ink">
                  {item.name}
                </span>
              ) : (
                <SwitchRow item={item} />
              )}
            </li>
          ))}
        </ul>
        <Link
          href="/businesses"
          className="mt-1 flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-brand-muted active:bg-paper-deep"
        >
          Manage businesses
        </Link>
        {others.length === 0 ? null : null}
      </div>
    </details>
  );
}

function SwitchRow({ item }: { item: BusinessListItem }) {
  return (
    <form action={switchBusinessAction}>
      <input type="hidden" name="businessId" value={item.id} />
      <input type="hidden" name="next" value="/dashboard" />
      <button
        type="submit"
        className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm font-semibold text-ink active:bg-lime/30"
      >
        {item.name}
      </button>
    </form>
  );
}

/** Compact phone control linking to the businesses list (bottom-tab friendly). */
export async function BusinessSwitcherMobileHint() {
  const workspace = await getWorkspace();
  if (!workspace?.business) return null;
  return (
    <Link
      href="/businesses"
      className="mt-1 block truncate text-xs font-semibold text-brand-muted md:hidden"
    >
      {workspace.business.name}
      {workspace.businesses.length > 1
        ? ` · ${workspace.businesses.length} businesses`
        : ""}
    </Link>
  );
}
