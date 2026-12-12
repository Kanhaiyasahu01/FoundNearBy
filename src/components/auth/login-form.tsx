import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoButton } from "@/components/auth/demo-button";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { signInWithGoogle } from "@/server/auth/actions";
import { homePathForRole } from "@/server/auth/roles";
import {
  getSessionUser,
  isGoogleAuthEnabled,
} from "@/server/auth/session";
import { cn } from "@/lib/utils";

export async function LoginForm() {
  const user = await getSessionUser();

  if (user) {
    redirect(homePathForRole(user.role));
  }

  const googleEnabled = isGoogleAuthEnabled();

  return (
    <main className="relative flex min-h-screen flex-col bg-paper">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(214,242,106,0.22),transparent_55%)]" />

      <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-6 py-16">
        <div>
          <Link
            href="/"
            className="font-display text-xl font-semibold tracking-tight text-ink"
          >
            FoundNearBy
          </Link>
          <h1 className="mt-8 font-display text-3xl font-semibold tracking-tight text-ink">
            Sign in
          </h1>
          <p className="mt-2 text-brand-muted">
            Owner access for your local visibility workspace.
          </p>
        </div>

        <DemoButton />

        {googleEnabled ? (
          <form action={signInWithGoogle}>
            <SubmitButton
              pendingLabel="Redirecting…"
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-12 w-full rounded-full bg-brand px-6 text-sm font-semibold text-lime hover:bg-brand-soft"
              )}
            >
              Continue with Google
              <ArrowRightIcon data-icon="inline-end" />
            </SubmitButton>
          </form>
        ) : (
          <div className="rounded-2xl border border-line bg-card p-4 text-sm text-brand-muted">
            Google OAuth is not configured yet. Add{" "}
            <code className="font-mono text-ink">AUTH_GOOGLE_ID</code> and{" "}
            <code className="font-mono text-ink">AUTH_GOOGLE_SECRET</code> to{" "}
            <code className="font-mono text-ink">.env</code>.
          </div>
        )}

        <Link
          href="/"
          className="text-sm font-medium text-brand-muted transition hover:text-ink"
        >
          ← Back to FoundNearBy
        </Link>
      </div>
    </main>
  );
}
