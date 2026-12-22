import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  UPTIMEROBOT_DASHBOARD_LABEL,
  UPTIMEROBOT_DASHBOARD_URL,
  uptimeRobotDashboardLinkAriaLabel,
} from "@/lib/ops/uptime-robot-shared";
import { cn } from "@/lib/utils";

type OpsUptimeRobotLinkProps = {
  className?: string;
};

/**
 * On-demand staff deep link to UptimeRobot (external dashboard only — no API).
 * Server-safe: static anchor via Button `render` (matches other ops external links).
 */
export function OpsUptimeRobotLink({ className }: OpsUptimeRobotLinkProps) {
  const ariaLabel = uptimeRobotDashboardLinkAriaLabel();

  return (
    <Button
      size="sm"
      variant="outline"
      className={cn("gap-1.5", className)}
      aria-label={ariaLabel}
      title={ariaLabel}
      render={
        <a
          href={UPTIMEROBOT_DASHBOARD_URL}
          target="_blank"
          rel="noopener noreferrer"
        />
      }
    >
      {UPTIMEROBOT_DASHBOARD_LABEL}
      <ExternalLink className="size-3.5 shrink-0 opacity-70" aria-hidden />
    </Button>
  );
}
