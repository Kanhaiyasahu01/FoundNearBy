import Link from "next/link";
import { Container } from "@/components/layout/container";
import { Separator } from "@/components/ui/separator";

export function SiteFooter() {
  return (
    <footer className="overflow-hidden bg-[#06102e] py-12 text-white/60">
      <Container>
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="font-display text-lg font-semibold text-white">
              FoundNearBy
            </p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed">
              Google Business Profile management for local businesses.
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
        <p className="poster mt-8 text-center text-[16vw] leading-[0.85] text-white/10 select-none xl:text-[15rem]" aria-hidden="true">
          FoundNearBy
        </p>
      </Container>
    </footer>
  );
}
