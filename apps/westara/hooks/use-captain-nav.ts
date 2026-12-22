"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { useDeployment } from "@/hooks/use-deployment";
import { filterCaptainMobileNav } from "@/lib/captain/core/captain-focus-shared";
import {
  buildCaptainMobileMoreGroupsTranslated,
  buildCaptainMobileNav,
  buildCaptainNavGroups,
  buildCaptainProfileMenuNavItems,
  filterCaptainProfileMenuNavItems,
} from "@/lib/captain/nav/captain-nav";
import { captainNavTranslatorFromIntl } from "@/lib/captain/nav/captain-nav-messages";
import {
  resolveCaptainMobileMoreNavGroups,
  resolveCaptainSidebarNavGroups,
} from "@/lib/captain/nav/captain-nav-visibility-shared";
import { filterRadarNavItems } from "@/lib/captain/radar/radar-preview-access-shared";
import { filterReportsNavItems } from "@/lib/captain/reports/reports-access-shared";
import { useCaptainContracts } from "@/providers/captain-contracts-provider";
import { useCaptainFocus } from "@/providers/captain-focus-provider";
import { useCaptainIlliquid } from "@/providers/captain-illiquid-provider";
import { usePortemonnaieNavEnabled } from "@/providers/captain-portemonnaie-nav";
import { useRadarPreviewAccess } from "@/providers/captain-radar-access";
import { useReportsAccess } from "@/providers/captain-reports-access";

export function useCaptainNav() {
  const t = useTranslations("nav");
  const { focus } = useCaptainFocus();
  const { illiquidEnabled } = useCaptainIlliquid();
  const { contractsEnabled } = useCaptainContracts();
  const portemonnaieEnabled = usePortemonnaieNavEnabled();
  const runtime = useDeployment();
  const showRadar = useRadarPreviewAccess();
  const reportsAllowed = useReportsAccess();

  return useMemo(() => {
    const translate = captainNavTranslatorFromIntl(t);
    const visibility = {
      focus,
      showRadar,
      illiquidEnabled,
      contractsEnabled,
      reportsAllowed,
      portemonnaieEnabled,
    };
    return {
      captainNavGroups: resolveCaptainSidebarNavGroups(
        buildCaptainNavGroups(translate),
        visibility,
      ),
      captainProfileMenuNavItems: filterCaptainProfileMenuNavItems(
        buildCaptainProfileMenuNavItems(translate),
        {
          isSaas: runtime.mode === "saas",
          showSovereignSupport: runtime.showSovereignBanner,
          mcpConnectorEnabled: runtime.mcpConnectorEnabled,
        },
      ),
      captainMobileNav: filterReportsNavItems(
        filterRadarNavItems(
          filterCaptainMobileNav(buildCaptainMobileNav(translate), focus),
          showRadar,
        ),
        reportsAllowed,
      ),
      captainMobileMoreGroups: resolveCaptainMobileMoreNavGroups(
        buildCaptainMobileMoreGroupsTranslated(translate),
        visibility,
      ),
    };
  }, [
    focus,
    runtime.mode,
    runtime.showSovereignBanner,
    runtime.mcpConnectorEnabled,
    illiquidEnabled,
    contractsEnabled,
    portemonnaieEnabled,
    showRadar,
    reportsAllowed,
    t,
  ]);
}
