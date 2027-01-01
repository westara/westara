"use client";

import { Gauge } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CaptainNavGlyph } from "@/components/captain/captain-nav-glyph";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

type SidebarOpsLinkProps = {
  isCollapsed: boolean;
};

export function SidebarOpsLink({ isCollapsed }: SidebarOpsLinkProps) {
  const pathname = usePathname();
  const tItems = useTranslations("nav.items");
  const isSovereign = useOptionalDeploymentRuntime()?.mode === "sovereign";

  if (isSovereign) return null;

  const label = tItems("ops");
  const isActive =
    pathname === "/ops" || pathname?.startsWith("/ops/") === true;

  const linkClassName = cn(
    "captain-sidebar-nav-item group relative flex text-sm",
    "items-center text-muted-foreground hover:text-foreground",
    isCollapsed ? "mx-auto size-10 justify-center gap-0 px-0" : "gap-2.5",
    isActive && "text-foreground",
  );

  const iconClassName = cn(
    "captain-sidebar-nav-icon inline-flex size-8 shrink-0 items-center justify-center",
    !isActive && "text-muted-foreground",
    isActive && "text-[var(--captain-gold)]",
  );

  const content = (
    <>
      <span className={iconClassName}>
        <CaptainNavGlyph icon={Gauge} />
      </span>
      {isCollapsed ? (
        <span className="sr-only">{label}</span>
      ) : (
        <span className="min-w-0 flex-1 overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none">
          <span
            className={cn(
              "block truncate text-sm font-medium whitespace-nowrap",
              isActive ? "font-medium text-foreground" : "font-medium",
            )}
          >
            {label}
          </span>
        </span>
      )}
    </>
  );

  const link = (
    <Link
      href="/ops"
      data-collapsed={isCollapsed ? "true" : undefined}
      data-active={isActive ? "true" : undefined}
      className={linkClassName}
      aria-current={isActive ? "page" : undefined}
      aria-label="Captain Ops"
    >
      {content}
    </Link>
  );

  if (!isCollapsed) return link;

  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipContent variant="panel" side="right" sideOffset={10}>
        <span className="text-sm font-medium">{label}</span>
      </TooltipContent>
    </Tooltip>
  );
}
