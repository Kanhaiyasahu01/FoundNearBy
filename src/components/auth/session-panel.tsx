import Link from "next/link";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { signOutAction } from "@/server/auth/actions";
import { presentUser } from "@/server/auth/present-user";
import { getSessionUser } from "@/server/auth/session";
import { cn } from "@/lib/utils";

export async function SessionPanel() {
  const user = await getSessionUser();

  return (
    <div className="rounded-2xl border border-line bg-card p-5 text-sm text-brand-muted">
      {user ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p>
            Signed in as{" "}
            <span className="font-medium text-ink">
              {presentUser(user).displayName}
            </span>
          </p>
          <form action={signOutAction}>
            <SubmitButton
              pendingLabel="Signing out…"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 rounded-full px-4"
              )}
            >
              Sign out
            </SubmitButton>
          </form>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p>You are not signed in.</p>
          <Link
            href="/login"
            className={cn(
              buttonVariants({ size: "sm" }),
              "h-9 rounded-full bg-brand px-4 font-semibold text-lime hover:bg-brand-soft"
            )}
          >
            Go to login
          </Link>
        </div>
      )}
    </div>
  );
}
