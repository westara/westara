import { CalmOnboardingSkeleton } from "@/components/onboarding/calm-onboarding-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ONBOARDING_ATMOSPHERE_CLASS,
  ONBOARDING_PANEL_CLASS,
} from "@/lib/captain/theme/quiet-surface-shared";
import { isPreferenceWizardEnabled } from "@/lib/onboarding/preference-wizard-shared";
import { cn } from "@/lib/utils";

/**
 * Sync leaf loading — never await i18n/DB (avoids parent blank + double flicker).
 * Mirrors Clean Light onboarding chrome shape for calm first paint. With the
 * wizard parked, only the calm screens (Ops switch) stay on this route.
 */
export default function OnboardingLoading() {
  if (!isPreferenceWizardEnabled()) return <CalmOnboardingSkeleton />;

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className={ONBOARDING_ATMOSPHERE_CLASS} aria-hidden />

      <div className="onboarding-flow-shell relative z-10 mx-auto max-w-5xl sm:px-6 sm:py-12">
        <header className="mb-8 sm:mb-10">
          <div className="onboarding-shell-chrome">
            <div className="flex items-center gap-2 sm:gap-[0.55rem]">
              {/* Match login/sign-up conversion mark (44px) */}
              <Skeleton className="size-11 shrink-0 rounded-lg" />
              <Skeleton className="hidden h-4 w-20 min-[420px]:block" />
            </div>
            <div className="flex items-center gap-0.5">
              <Skeleton className="size-9 rounded-lg" />
              <Skeleton className="h-9 w-14 rounded-md" />
              <Skeleton className="size-9 rounded-lg" />
              <Skeleton className="size-9 rounded-lg" />
            </div>
          </div>

          <div className="mt-6 space-y-3 sm:mt-8">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-10 w-64 sm:h-11 sm:w-80" />
            <Skeleton className="hidden h-4 w-40 lg:block" />
          </div>

          <div className="mt-6 flex flex-col gap-3.5 sm:mt-8 sm:gap-4 lg:hidden">
            <div className="grid grid-cols-3">
              {(["a", "b", "c"] as const).map((id) => (
                <div key={id} className="flex flex-col items-center gap-1.5">
                  <Skeleton className="size-8 shrink-0 rounded-full" />
                  <Skeleton className="h-5 w-14 max-w-full rounded" />
                </div>
              ))}
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
        </header>

        <div className="mb-6 grid gap-5 sm:mb-8 sm:gap-6 lg:grid-cols-[220px_1fr]">
          <div className="hidden space-y-2 lg:block">
            {(["a", "b", "c"] as const).map((id) => (
              <Skeleton key={id} className="h-10 w-full rounded-lg" />
            ))}
          </div>

          <div className="min-w-0">
            <div className={cn(ONBOARDING_PANEL_CLASS, "space-y-5 p-0 sm:p-8")}>
              <Skeleton className="h-[4.5rem] w-full rounded-2xl" />
              <Skeleton className="h-[4.5rem] w-full rounded-2xl" />
              <Skeleton className="h-[4.5rem] w-full rounded-2xl" />
              <div className="border-t border-border/60 pt-6">
                <Skeleton className="h-11 w-full rounded-full" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
