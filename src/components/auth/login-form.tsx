import { ArrowRightIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoButton } from "@/components/auth/demo-button";
import { SubmitButton } from "@/components/ui/submit-button";
import { signInWithGoogle } from "@/server/auth/actions";
import { homePathForRole } from "@/server/auth/roles";
import { getSessionUser, isGoogleAuthEnabled } from "@/server/auth/session";

const promises = ["Replies, posts and photos, prepared for you", "Nothing reaches Google without your OK", "Start with a free audit"] as const;

/** Sign-in: the promise on the forest side, the two ways in on the other. Stacked on a phone. */
export async function LoginForm() {
  const user = await getSessionUser();

  if (user) {
    redirect(homePathForRole(user.role));
  }

  const googleEnabled = isGoogleAuthEnabled();

  return (
    <main className="grid min-h-dvh bg-paper lg:grid-cols-2">
      <section className="flex flex-col justify-between gap-10 bg-brand px-6 py-8 text-white lg:p-14">
        <Link href="/" className="font-display text-xl font-semibold tracking-tight">
          FoundNearBy
        </Link>
        <div>
          <p className="poster text-[clamp(3.5rem,8vw,7.5rem)]" aria-hidden="true">
            <span className="block">Get found.</span> <span className="block text-lime">Get visited.</span>
          </p>
          <ul className="mt-8 hidden flex-col gap-3 lg:flex">
            {promises.map((item) => (
              <li key={item} className="flex items-center gap-3 text-base text-white/80">
                <CheckIcon className="size-4 text-lime" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <Link href="/" className="hidden text-sm font-medium text-white/70 transition hover:text-white lg:inline">
          ← Back to FoundNearBy
        </Link>
      </section>

      <section className="flex items-start justify-center px-6 py-10 lg:items-center">
        <div className="flex w-full max-w-md flex-col gap-4">
          <div className="mb-2">
            <h1 className="poster text-5xl text-ink md:text-6xl">Sign in</h1>
            <p className="mt-3 text-brand-muted">Owner access for your local visibility workspace.</p>
          </div>

          <DemoButton />

          {googleEnabled ? (
            <form action={signInWithGoogle}>
              <SubmitButton
                pendingLabel="Redirecting…"
                className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-semibold text-lime transition hover:bg-brand-soft"
              >
                Continue with Google
                <ArrowRightIcon className="size-4" />
              </SubmitButton>
            </form>
          ) : (
            <div className="rounded-3xl border border-line bg-card p-5 text-sm text-brand-muted">
              Google OAuth is not configured yet. Add <code className="font-mono text-ink">AUTH_GOOGLE_ID</code> and{" "}
              <code className="font-mono text-ink">AUTH_GOOGLE_SECRET</code> to <code className="font-mono text-ink">.env</code>.
            </div>
          )}

          <Link href="/" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-muted hover:text-ink lg:hidden">
            ← Back to FoundNearBy
          </Link>
        </div>
      </section>
    </main>
  );
}
