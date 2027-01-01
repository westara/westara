import {
  CALM_FONT_CLASS,
  CalmBrandStyle,
} from "@/components/onboarding/calm-brand";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import "./calm-onboarding.css";

/** The calm canvas before its first question is there. Same places, no words. */
export function CalmOnboardingSkeleton() {
  return (
    <div
      className={cn("calm", CALM_FONT_CLASS)}
      data-testid="calm-onboarding-skeleton"
      aria-hidden
    >
      <CalmBrandStyle />
      <div className="calm__bar">
        <Skeleton className="size-11 rounded-lg" />
      </div>
      <div className="calm__main">
        <div className="calm__top" />
        <div className="calm__heading grid justify-items-center gap-3">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-5 w-72 max-w-full" />
        </div>
      </div>
    </div>
  );
}
