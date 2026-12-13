import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Separator } from "@/components/ui/separator";

export function SiteFooter() {
  return (
    <footer className="bg-brand py-10 text-white/55">
      <Container>
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="font-display text-lg font-semibold text-white">
              FoundNearBy
            </p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed">
              For every local business: an accurate, active and trusted Google profile, so nearby customers find you and choose you.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link href="/#what-it-does" className="hover:text-lime">
              Product
            </Link>
            <Link href="/#how-it-works" className="hover:text-lime">
              How it works
            </Link>
            <Link href="/pricing" className="hover:text-lime">
              Pricing
            </Link>
            <Link href="/#audit" className="hover:text-lime">
              Free audit
            </Link>
            <Link href="/#faq" className="hover:text-lime">
              FAQ
            </Link>
            <Link href="/login" className="hover:text-lime">
              Sign in
            </Link>
          </div>
        </div>

        <Separator className="my-8 bg-white/10" />

        <p className="text-sm">© 2026 FoundNearBy</p>
        <p aria-hidden="true" className="poster mt-8 overflow-hidden text-center text-[clamp(2.75rem,15vw,13rem)] text-lime">
          FoundNearBy
        </p>
      </Container>
    </footer>
  );
}
