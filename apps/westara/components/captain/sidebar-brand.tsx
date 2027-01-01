"use client";

import { PanelRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { MouseEvent, Ref } from "react";

import { CaptainMark } from "@/components/captain/captain-mark";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBridgeHomeHref } from "@/hooks/use-bridge-home-href";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

type CaptainSidebarBrandProps = {
  isCollapsed: boolean;
  /** Collapsed rail: the crane becomes the expand control (one item per row). */
  onExpand?: (event: MouseEvent<HTMLButtonElement>) => void;
  expandLabel?: string;
  expandRef?: Ref<HTMLButtonElement>;
};

export function CaptainSidebarBrand({
  isCollapsed,
  onExpand,
  expandLabel,
  expandRef,
}: CaptainSidebarBrandProps) {
  const t = useTranslations("metadata");
  /** Straight to the dashboard `/bridge` would open (no redirect hop). */
  const homeHref = useBridgeHomeHref();
  const linkAria = formatMessage(t.raw("brandLinkAria"), {
    appTitle: t("appTitle"),
    defaultTitle: t("captainDefaultTitle"),
  });

  if (isCollapsed && onExpand) {
    return (
      <div className="relative mx-auto flex size-10 shrink-0 items-center justify-center leading-none">
        <Tooltip>
          <TooltipTrigger
            ref={expandRef}
            type="button"
            className="captain-sidebar-expand"
            onClick={onExpand}
            aria-label={expandLabel}
            data-wst-logo
            data-testid="captain-sidebar-expand"
          >
            <CaptainMark
              size={32}
              framed={false}
              className="captain-sidebar-expand__mark shrink-0"
              priority
            />
            <PanelRight
              className="captain-sidebar-expand__icon size-4"
              aria-hidden
            />
          </TooltipTrigger>
          <TooltipContent side="right" hideArrow>
            {expandLabel}
          </TooltipContent>
        </Tooltip>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "captain-sidebar-brand relative flex items-center leading-none",
        isCollapsed
          ? "mx-auto size-10 shrink-0 justify-center overflow-visible"
          : "min-w-0 flex-1 overflow-hidden",
      )}
    >
      <Link
        href={homeHref}
        className={cn(
          "flex items-center rounded-lg",
          "transition-opacity duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]",
          "hover:opacity-90",
          isCollapsed ? "size-10 shrink-0 justify-center" : "min-w-0 gap-1.5",
        )}
        aria-label={linkAria}
        data-wst-logo
      >
        {/* Transparent field — no medallion ring / outline card (matches captains bar). */}
        <CaptainMark
          size={isCollapsed ? 32 : 44}
          framed={false}
          className="shrink-0"
          priority
        />
        {isCollapsed ? null : (
          <span className="captain-sidebar-brand-wordmark captain-wordmark block min-w-0 truncate text-[1.25rem] text-foreground transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none">
            {t("brandTitle")}
          </span>
        )}
      </Link>
    </div>
  );
}
