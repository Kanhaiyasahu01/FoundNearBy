import { redirect } from "next/navigation";
import { HelpButton } from "@/components/onboarding/help-button";
import { StartFork } from "@/components/onboarding/start-fork";
import {
  BasicsStep,
  ContactStep,
  OfferStep,
} from "@/components/onboarding/steps";
import { WizardShell } from "@/components/onboarding/wizard-shell";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import {
  firstIncompleteStep,
  isFreshStart,
  needsOnboarding,
  ONBOARDING_STEPS,
  resolveRequestedStep,
} from "@/server/business/progress";
import { getGbpProvider } from "@/server/channels/gbp/factory";

type OnboardingViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Read a single string query value; arrays and absent values become undefined. */
function firstValue(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Onboarding entry. A brand-new owner first sees the fork ("Import from Google"
 * or "Enter details"); choosing manual entry (or already having a draft) shows
 * the save/resume wizard. The current step is derived from what is already
 * saved, so closing the tab and coming back lands on the right question.
 *
 * Loop safety: /dashboard sends incomplete owners here, and this page sends
 * COMPLETE owners to /dashboard — both read the same cached workspace, so the
 * two redirects can never both fire.
 */
export async function OnboardingView({ searchParams }: OnboardingViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!needsOnboarding(workspace)) redirect("/dashboard");

  const params = await searchParams;
  // Capped so a crafted URL cannot stuff a huge message into the page.
  const error = firstValue(params.error)?.slice(0, 200);

  if (isFreshStart(workspace) && firstValue(params.path) !== "manual") {
    const provider = getGbpProvider();
    return (
      <StartFork
        importProvider={
          provider
            ? { displayName: provider.displayName, isSandbox: provider.isSandbox }
            : null
        }
        error={error}
      />
    );
  }

  const current = firstIncompleteStep(workspace);
  const step = resolveRequestedStep(firstValue(params.step), current);
  const stepIndex = ONBOARDING_STEPS.indexOf(step);
  const business = workspace?.business ?? null;
  const location = business?.location ?? null;
  // Step 1 goes back to the fork only before anything is saved.
  const back =
    stepIndex > 0
      ? `/onboarding?step=${ONBOARDING_STEPS[stepIndex - 1]}`
      : business
        ? undefined
        : "/onboarding";
  const shell = {
    stepNumber: stepIndex + 1,
    totalSteps: ONBOARDING_STEPS.length,
    error,
    backHref: back,
  };

  switch (step) {
    case "basics":
      return (
        <>
          <WizardShell
            {...shell}
            title="Let's get you set up"
            description="Just your business name and city. You can change anything later."
          >
            <BasicsStep defaultName={business?.name} defaultCity={location?.city} />
          </WizardShell>
          <HelpButton />
        </>
      );
    case "offer":
      return (
        <>
          <WizardShell
            {...shell}
            title="What do you do?"
            description="Pick your category and add a few services. Prices and details can wait."
          >
            <OfferStep
              defaultCategory={business?.category}
              defaultType={business?.type}
              defaultServices={business?.services.map((service) => service.name) ?? []}
            />
          </WizardShell>
          <HelpButton />
        </>
      );
    case "contact":
      return (
        <>
          <WizardShell
            {...shell}
            title="How can customers contact you?"
            description="One number is enough. Everything else is optional."
          >
            <ContactStep
              defaultPhone={location?.phone}
              defaultWhatsapp={location?.whatsapp}
              defaultWebsite={business?.website}
              defaultGoogleUrl={
                location?.channels.find(
                  (channel) => channel.channel === "GOOGLE_BUSINESS_PROFILE"
                )?.url
              }
            />
          </WizardShell>
          <HelpButton />
        </>
      );
  }
}
