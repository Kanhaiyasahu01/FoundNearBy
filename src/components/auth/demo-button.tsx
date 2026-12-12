import { PlayIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";
import { startDemoAction } from "@/server/demo/actions";
import { isDemoEnabled } from "@/server/demo/config";

/** One click into a private sample business. Renders nothing unless the demo is switched on. */
export function DemoButton({ className }: { className?: string }) {
  if (!isDemoEnabled()) return null;
  return (
    <form action={startDemoAction}>
      <SubmitButton
        pendingLabel="Setting up your demo…"
        className={cn(buttonVariants({ size: "lg" }), "h-12 w-full rounded-full px-6 text-sm font-semibold", className)}
      >
        <PlayIcon className="size-4 fill-current" />
        Try the live demo, no sign-up
      </SubmitButton>
    </form>
  );
}
