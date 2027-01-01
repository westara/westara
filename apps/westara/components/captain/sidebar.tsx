"use client";

/**
 * Captain sidebar — grouped nav, premium user menu.
 * Visual system aligned with Logbook trade sheet (40px rhythm, captain-* tokens).
 */

import { PanelLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { type MouseEvent, useCallback, useEffect, useRef } from "react";
import { CalmHelpMenu } from "@/components/captain/calm/calm-help-menu";
import { CaptainFocusStagger } from "@/components/captain/captain-focus-motion";
import { NavHintsCallout } from "@/components/captain/nav-hints-callout";
import { CaptainSidebarBrand } from "@/components/captain/sidebar-brand";
import { SidebarFeedbackLink } from "@/components/captain/sidebar-feedback-link";
import { CaptainSidebarFooter } from "@/components/captain/sidebar-footer";
import { SidebarHelpLink } from "@/components/captain/sidebar-help-link";
import { SidebarNavGroup } from "@/components/captain/sidebar-nav-group";
import { SidebarOpsLink } from "@/components/captain/sidebar-ops-link";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCaptainNav } from "@/hooks/use-captain-nav";
import { useNavHintsEligibility } from "@/hooks/use-nav-hints";
import type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

export { CaptainMobileNav } from "@/components/captain/captain-mobile-nav";

type CaptainSidebarProps = {
  isCollapsed: boolean;
  onToggle?: () => void;
  suppressHydrationWarning?: boolean;
  onboardingCompletedAt?: string | null;
  /** Showcase and other is_demo households hide the lines under nav items. */
  demoHousehold?: boolean;
  hasOpsAccess?: boolean;
  userEmail?: string | null;
  userDisplayName?: string | null;
  userId?: string | null;
  householdChrome?: HouseholdChromeSnapshot | null;
};

export function CaptainSidebar({
  isCollapsed,
  onToggle,
  suppressHydrationWarning,
  onboardingCompletedAt = null,
  demoHousehold = false,
  hasOpsAccess = false,
  userEmail = null,
  userDisplayName = null,
  userId = null,
  householdChrome = null,
}: CaptainSidebarProps) {
  const t = useTranslations("nav.aria");
  const { captainNavGroups } = useCaptainNav();
  const { focus } = useCaptainFocus();
  const showNavHints = useNavHintsEligibility(
    onboardingCompletedAt,
    demoHousehold,
  );
  const deployment = useOptionalDeploymentRuntime();
  const showOpsNav = hasOpsAccess && deployment?.mode !== "sovereign";
  const calmChrome = deployment?.calmOnboardingEnabled === true;
  const collapseRef = useRef<HTMLButtonElement>(null);
  const expandRef = useRef<HTMLButtonElement>(null);
  /** How the last toggle was triggered; pointer toggles keep focus put. */
  const toggleSourceRef = useRef<"keyboard" | "pointer" | null>(null);
  /** The header held focus, so a toggle that unmounts its button owes it back. */
  const headerHasFocusRef = useRef(false);
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const source = toggleSourceRef.current;
    toggleSourceRef.current = null;
    if (source === "pointer") {
      // The clicked button may have unmounted while focused; forget it.
      headerHasFocusRef.current = false;
      return;
    }
    const active = document.activeElement;
    const focusDropped =
      headerHasFocusRef.current && (active == null || active === document.body);
    if (source === "keyboard" || focusDropped) {
      (isCollapsed ? expandRef : collapseRef).current?.focus();
    }
  }, [isCollapsed]);

  const handleToggle = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      // detail 0 = Enter / Space; a real click reports the click count.
      toggleSourceRef.current = event.detail === 0 ? "keyboard" : "pointer";
      onToggle?.();
    },
    [onToggle],
  );

  // Native focusin/focusout: the header is not interactive itself, it only
  // tracks whether one of its buttons held focus.
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const onFocusIn = () => {
      headerHasFocusRef.current = true;
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && header.contains(next)) return;
      // A focused button removed from the DOM blurs with no next target:
      // keep the flag so the toggle effect can hand focus to the new control.
      const target = event.target;
      if (next == null && target instanceof Node && !target.isConnected) return;
      headerHasFocusRef.current = false;
    };
    header.addEventListener("focusin", onFocusIn);
    header.addEventListener("focusout", onFocusOut);
    return () => {
      header.removeEventListener("focusin", onFocusIn);
      header.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return (
    <TooltipProvider delay={200}>
      <aside
        suppressHydrationWarning={suppressHydrationWarning}
        className={cn(
          // h-full + min-h-0 + overflow-hidden: column is shell-bounded so
          // feedback stays in view; nav scrolls when long.
          "captain-sidebar hidden h-full max-h-full min-h-0 shrink-0 flex-col overflow-hidden md:flex",
          isCollapsed && "captain-sidebar--collapsed",
          "border-r border-[var(--border-80)]",
          "transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          isCollapsed
            ? "w-[var(--sidebar-width-collapsed)]"
            : "w-[var(--sidebar-width-expanded)]",
        )}
      >
        <div
          ref={headerRef}
          className="captain-sidebar-header captain-shell-header-row shrink-0"
        >
          {/* Collapsed: the crane is the expand control, so the row keeps the
              bar height and both hairlines meet. Search lives in the bar. */}
          <CaptainSidebarBrand
            isCollapsed={isCollapsed}
            onExpand={onToggle ? handleToggle : undefined}
            expandLabel={t("expandSidebar")}
            expandRef={expandRef}
          />
          {onToggle && !isCollapsed ? (
            <div className="captain-sidebar-tools">
              <button
                ref={collapseRef}
                type="button"
                className="captain-bar-action-btn"
                onClick={handleToggle}
                aria-label={t("collapseSidebar")}
              >
                <PanelLeft className="size-4" aria-hidden />
              </button>
            </div>
          ) : null}
        </div>

        <nav
          aria-label={t("navigation")}
          className={cn(
            "captain-sidebar-nav flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain",
            // Collapsed: items self-center via mx-auto; keep horizontal pad
            // equal on nav / docks so the icon rail is one vertical axis.
            // Compact group gap so docked feedback keeps bottom air.
            isCollapsed
              ? "items-stretch gap-1.5 px-2.5 py-3"
              : "gap-1.5 px-[var(--sidebar-pad-inline)] py-[var(--sidebar-pad-block)]",
          )}
        >
          {showNavHints ? (
            <NavHintsCallout
              eligible
              collapsed={isCollapsed}
              className="mb-1"
            />
          ) : null}
          <CaptainFocusStagger
            motionKey={focus}
            className={cn(
              "flex flex-col gap-1.5",
              isCollapsed && "items-stretch",
            )}
          >
            {captainNavGroups.map((group, groupIndex) => (
              <SidebarNavGroup
                key={group.id ?? `group-${groupIndex}`}
                group={group}
                groupIndex={groupIndex}
                isCollapsed={isCollapsed}
                showNavHints={showNavHints}
              />
            ))}
          </CaptainFocusStagger>
        </nav>

        {showOpsNav ? (
          <div
            className={cn(
              "captain-sidebar-ops-dock shrink-0 border-t border-[var(--border-80)]/50",
              isCollapsed
                ? "px-2.5 py-2"
                : "px-[var(--sidebar-pad-inline)] py-2",
            )}
          >
            <SidebarOpsLink isCollapsed={isCollapsed} />
          </div>
        ) : null}

        <div
          className={cn(
            "captain-sidebar-feedback-dock flex shrink-0 flex-col gap-0.5 border-t border-[var(--border-80)]/60",
            isCollapsed ? "px-2.5 py-2" : "px-[var(--sidebar-pad-inline)] py-2",
          )}
        >
          <SidebarFeedbackLink isCollapsed={isCollapsed} />
          {calmChrome ? (
            <CalmHelpMenu isCollapsed={isCollapsed} />
          ) : (
            <SidebarHelpLink isCollapsed={isCollapsed} />
          )}
        </div>
        <CaptainSidebarFooter
          userEmail={userEmail}
          userDisplayName={userDisplayName}
          userId={userId}
          householdChrome={householdChrome}
          isCollapsed={isCollapsed}
        />
      </aside>
    </TooltipProvider>
  );
}
