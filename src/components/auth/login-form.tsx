import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoButton } from "@/components/auth/demo-button";
import { SubmitButton } from "@/components/ui/submit-button";
import { signInWithGoogle } from "@/server/auth/actions";
import { homePathForRole } from "@/server/auth/roles";
import {
  getSessionUser,
  isGoogleAuthEnabled,
} from "@/server/auth/session";

export async function LoginForm() {
  const user = await getSessionUser();

  if (user) {
    redirect(homePathForRole(user.role));
  }

  const googleEnabled = isGoogleAuthEnabled();

  return (
    <main className="hero-sky dark flex min-h-screen flex-col items-center justify-center bg-brand px-4 py-12 text-ink">
      <div className="hero-rise w-full max-w-md text-center">
        <Link href="/" className="font-display text-xl font-semibold tracking-tight text-white">
          FoundNearBy
        </Link>
        <p className="poster mt-8 text-6xl text-white sm:text-7xl" aria-hidden="true">
          Get found. <span className="text-gradient-on-blue block">Get visited.</span>
        </p>

        <div className="mt-8 flex flex-col gap-4 rounded-[2rem] bg-white p-6 text-center text-[#16181d] shadow-[0_40px_90px_-40px_rgba(2,12,48,0.9)] sm:p-8">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
            <p className="mt-1 text-sm text-[#667085]">Owner access for your local visibility workspace.</p>
          </div>

          <DemoButton />

          {googleEnabled ? (
            <form action={signInWithGoogle}>
              <SubmitButton
                pendingLabel="Redirecting…"
                className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full border border-black/10 bg-[#f5f7fb] px-6 text-sm font-semibold text-[#16181d] transition hover:bg-[#e8f0fe]"
              >
                Continue with Google
                <ArrowRightIcon className="size-4" />
              </SubmitButton>
            </form>
          ) : (
            <div className="rounded-2xl bg-[#f5f7fb] p-4 text-sm text-[#667085]">
              Google OAuth is not configured yet. Add <code className="font-mono text-[#16181d]">AUTH_GOOGLE_ID</code> and{" "}
              <code className="font-mono text-[#16181d]">AUTH_GOOGLE_SECRET</code> to <code className="font-mono text-[#16181d]">.env</code>.
            </div>
          )}
        </div>

        <Link href="/" className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-white/80 transition hover:text-white">
          ← Back to FoundNearBy
        </Link>
      </div>
    </main>
  );
}
