import { PlayIcon } from "lucide-react";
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
        className={cn("btn-glow w-full ring-1 ring-white/40", className)}
      >
        <span className="btn-glow-icon">
          <PlayIcon className="size-4 fill-current" />
        </span>
        Try the live demo, no sign-up
      </SubmitButton>
    </form>
  );
}
