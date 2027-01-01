"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { CaptainNavGlyph } from "@/components/captain/captain-nav-glyph";
import { useFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type SidebarFeedbackLinkProps = {
  isCollapsed: boolean;
};

export function SidebarFeedbackLink({ isCollapsed }: SidebarFeedbackLinkProps) {
  const tItems = useTranslations("nav.items");
  const tFeedback = useTranslations("nav.feedback");
  const { openFeedback } = useFeedbackSheet();
  const label = tItems("feedback");

  const linkClassName = cn(
    "captain-sidebar-nav-item group relative flex text-left text-sm",
    "items-center text-muted-foreground hover:text-foreground",
    isCollapsed ? "mx-auto size-10 justify-center gap-0 px-0" : "gap-2.5",
  );

  const trigger = (
    <button
      type="button"
      data-collapsed={isCollapsed ? "true" : undefined}
      data-testid={
        isCollapsed
          ? "sidebar-feedback-link-collapsed"
          : "sidebar-feedback-link"
      }
      className={linkClassName}
      aria-label={tFeedback("ariaLabel")}
      onClick={() => openFeedback()}
    >
      <span className="captain-sidebar-nav-icon inline-flex size-8 shrink-0 items-center justify-center text-muted-foreground">
        <CaptainNavGlyph icon={MessageCircle} />
      </span>
      {isCollapsed ? null : (
        <span className="min-w-0 flex-1 overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none">
          <span className="block truncate text-sm font-medium whitespace-nowrap">
            {label}
          </span>
        </span>
      )}
    </button>
  );

  if (!isCollapsed) return trigger;

  return (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent variant="panel" side="right" sideOffset={10}>
        <span className="text-sm font-medium">{label}</span>
      </TooltipContent>
    </Tooltip>
  );
}
