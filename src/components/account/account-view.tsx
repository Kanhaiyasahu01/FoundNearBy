import {
  Building2Icon,
  CheckCircle2Icon,
  ChevronRightIcon,
  CreditCardIcon,
  FileTextIcon,
  StoreIcon,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import {
  AutomationCard,
  AutomationCardSkeleton,
} from "@/components/account/automation-card";
import {
  GoogleConnectionCard,
  GoogleConnectionCardSkeleton,
} from "@/components/account/google-connection-card";
import { DevResetSection } from "@/components/account/dev-reset-section";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { PlanStrip } from "@/components/billing/plan-strip";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { requireUser } from "@/server/auth/guards";
import { presentUser } from "@/server/auth/present-user";
import { ROLE_LABELS, UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";

type AccountViewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/** Business lives here (not a primary tab) so Home stays action-focused. */
const SHORTCUTS = [
  { href: "/upgrade", label: "Plan and billing", icon: CreditCardIcon },
  { href: "/business", label: "Business profile", icon: StoreIcon },
  { href: "/businesses", label: "Your businesses", icon: Building2Icon },
  { href: "/account/templates", label: "Reply templates", icon: FileTextIcon },
] as const;

/**
 * Settings-style screen for every role (the tab bar's last tab): who you are,
 * shortcuts, sign out. Shortcuts are owner-only, so admins just see the profile.
 */
export async function AccountView({ searchParams }: AccountViewProps = {}) {
  const user = await requireUser();
  const { displayName } = presentUser(user);
  const showShortcuts = user.role !== UserRole.ADMIN;
  const params = searchParams ? await searchParams : {};
  const workspace = showShortcuts ? await getWorkspace() : null;
  const automationSaved = params.automation === "1";

  return (
    <div className={`mx-auto flex w-full max-w-xl flex-col gap-4 fnb-desktop-accountGrid`}>
      {automationSaved ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          <CheckCircle2Icon className="size-4" />
          Automation settings saved.
        </p>
      ) : null}
      <section className={`fnb-desktop-accountProfile flex items-center gap-4 rounded-3xl border border-line bg-card p-5`}>
        <span
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand font-display text-xl font-semibold text-lime"
        >
          {displayName.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-display text-xl font-semibold text-ink">
            {displayName}
          </h1>
          {user.email ? (
            <p className="truncate text-sm text-brand-muted">{user.email}</p>
          ) : null}
          <span className="mt-1.5 inline-flex rounded-full bg-lime/70 px-2.5 py-0.5 text-xs font-semibold text-accent-ink">
            {ROLE_LABELS[user.role]}
          </span>
        </div>
      </section>

      {workspace ? (
        <Suspense fallback={null}>
          <PlanStrip organizationId={workspace.organizationId} />
        </Suspense>
      ) : null}

      {showShortcuts ? (
        // Own Suspense leaf: the grant lookup must never delay the profile card above.
        <Suspense fallback={<GoogleConnectionCardSkeleton />}>
          <GoogleConnectionCard />
        </Suspense>
      ) : null}

      {showShortcuts ? (
        // Test and demo tool; renders nothing in production unless the email is on the allowlist.
        <Suspense fallback={null}>
          <DevResetSection needsConfirm={params.reset === "confirm"} />
        </Suspense>
      ) : null}

      {showShortcuts ? (
        <Suspense fallback={<AutomationCardSkeleton />}>
          <AutomationCard />
        </Suspense>
      ) : null}

      <section className="rounded-3xl border border-line bg-card p-5">
        <h2 className="font-display text-base font-semibold text-ink">
          Appearance
        </h2>
        <p className="mt-1 text-sm text-brand-muted">
          Light, dark, or match your phone.
        </p>
        <ThemeToggle variant="segmented" className="mt-4" />
      </section>

      {showShortcuts ? (
        <ul className="overflow-hidden rounded-3xl border border-line bg-card">
          {SHORTCUTS.map(({ href, label, icon: Icon }) => (
            <li key={href} className="border-b border-line last:border-b-0">
              <Link
                href={href}
                className="flex min-h-14 items-center gap-3 px-5 text-sm font-semibold text-ink transition active:bg-lime/30"
              >
                <Icon className="size-5 text-brand-muted" />
                <span className="flex-1">{label}</span>
                <ChevronRightIcon className="size-4 text-brand-muted" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <SignOutButton />
    </div>
  );
}
