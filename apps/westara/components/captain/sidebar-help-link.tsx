"use client";

import { CircleHelp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CaptainNavGlyph } from "@/components/captain/captain-nav-glyph";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { WESTARA_HELP_LEARN_HREF } from "@/lib/captain/about/westara-about-shared";
import { cn } from "@/lib/utils";

type SidebarHelpLinkProps = {
  isCollapsed: boolean;
};

export function SidebarHelpLink({ isCollapsed }: SidebarHelpLinkProps) {
  const pathname = usePathname();
  const tItems = useTranslations("nav.items");
  const label = tItems("helpFaq");
  const isActive =
    pathname === WESTARA_HELP_LEARN_HREF ||
    pathname?.startsWith(`${WESTARA_HELP_LEARN_HREF}/`) === true;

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
        <CaptainNavGlyph icon={CircleHelp} />
      </span>
      {isCollapsed ? (
        <span className="sr-only">{label}</span>
      ) : (
        <span className="min-w-0 flex-1 overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none">
          <span className="block truncate text-sm font-medium whitespace-nowrap">
            {label}
          </span>
        </span>
      )}
    </>
  );

  const link = (
    <Link
      href={WESTARA_HELP_LEARN_HREF}
      data-collapsed={isCollapsed ? "true" : undefined}
      data-active={isActive ? "true" : undefined}
      data-testid="sidebar-help-link"
      className={linkClassName}
      aria-current={isActive ? "page" : undefined}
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
