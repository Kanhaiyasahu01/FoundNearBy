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
        className={cn(
          "inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-full bg-lime py-1.5 pr-6 pl-1.5 text-sm font-semibold text-brand transition hover:bg-lime/90 active:scale-[0.98]",
          className
        )}
      >
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-lime">
          <PlayIcon className="size-4 fill-current" />
        </span>
        Try the live demo, no sign-up
      </SubmitButton>
    </form>
  );
}
