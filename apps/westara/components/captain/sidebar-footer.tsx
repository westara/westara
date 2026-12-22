"use client";

import { useTranslations } from "next-intl";

import { CaptainSidebarUserMenu } from "@/components/captain/sidebar-user-menu";
import { useIsSovereign } from "@/hooks/use-deployment";
import type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";
import { cn } from "@/lib/utils";

type CaptainSidebarFooterProps = {
  userEmail?: string | null;
  userDisplayName?: string | null;
  userId?: string | null;
  householdChrome?: HouseholdChromeSnapshot | null;
  isCollapsed?: boolean;
};

export function CaptainSidebarFooter({
  userEmail,
  userDisplayName,
  userId = null,
  householdChrome = null,
  isCollapsed = false,
}: CaptainSidebarFooterProps) {
  const isSovereign = useIsSovereign();
  const tUserMenu = useTranslations("nav.userMenu");

  if (!userEmail) return null;

  return (
    <div
      className={cn(
        "captain-sidebar-account-dock shrink-0 border-t border-[var(--border-80)]",
        isCollapsed ? "flex justify-center p-2.5" : "py-1",
      )}
    >
      {isSovereign && !isCollapsed ? (
        <p
          className="mb-2 px-0.5 text-xs font-medium tracking-wide text-muted-foreground"
          data-testid="captain-sidebar-sovereign-status"
        >
          {tUserMenu("sovereignDeployment")}
        </p>
      ) : null}
      <CaptainSidebarUserMenu
        userEmail={userEmail}
        userDisplayName={userDisplayName}
        userId={userId}
        householdChrome={householdChrome}
        isCollapsed={isCollapsed}
        surface="rail"
      />
    </div>
  );
}
