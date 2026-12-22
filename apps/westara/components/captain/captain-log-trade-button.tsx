import { Plus } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  FAMILY_WEALTH_ACCOUNTS_HREF,
  resolveInvestCaptureHref,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import { CAPTAIN_TOOLBAR_CONTROL_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

type CaptainLogTradeButtonProps = {
  href?: string;
  accountId?: string;
  className?: string;
  /**
   * When false and no accountId is provided, routes to Accounts instead of
   * a bare logbook create deep link.
   */
  hasPortfolioAccount?: boolean;
  label?: string;
  setupLabel?: string;
};

export function CaptainLogTradeButton({
  href,
  accountId,
  className,
  hasPortfolioAccount = true,
  label = "Log a trade",
  setupLabel = "Add portfolio account",
}: CaptainLogTradeButtonProps) {
  const scoped =
    accountId && accountId !== "all"
      ? `/log?create=1&accountId=${encodeURIComponent(accountId)}`
      : null;

  const target =
    href ?? scoped ?? resolveInvestCaptureHref({ hasPortfolioAccount });

  const showSetup =
    !href &&
    !scoped &&
    !hasPortfolioAccount &&
    target === FAMILY_WEALTH_ACCOUNTS_HREF;

  return (
    <Button
      variant="gold"
      className={cn(
        CAPTAIN_TOOLBAR_CONTROL_CLASS,
        "gap-2 px-3 captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
        className,
      )}
      render={<Link href={target} />}
    >
      <Plus className="size-4" aria-hidden />
      {showSetup ? setupLabel : label}
    </Button>
  );
}
