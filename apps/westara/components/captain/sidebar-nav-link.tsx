"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { CaptainNavGlyph } from "@/components/captain/captain-nav-glyph";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type SidebarNavLinkItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

type SidebarNavLinkProps = {
  item: SidebarNavLinkItem;
  active: boolean;
  isCollapsed: boolean;
  navHint?: string;
};

function SidebarNavLinkContent({
  item,
  active,
  isCollapsed,
  navHint,
}: SidebarNavLinkProps) {
  const showMeta = !isCollapsed && Boolean(navHint);

  return (
    <>
      <span
        data-active={active ? "true" : undefined}
        className={cn(
          "captain-sidebar-nav-icon inline-flex size-8 shrink-0 items-center justify-center",
          showMeta && "mt-0.5",
          !active && "text-muted-foreground",
          active && "text-[var(--captain-gold)]",
        )}
      >
        <CaptainNavGlyph icon={item.icon} active={active} />
      </span>
      {/*
        Collapsed: omit label from flex layout (gap + max-w-0 still offsets
        the icon rail). Keep a sr-only label for a11y when tooltips are off.
      */}
      {isCollapsed ? (
        <span className="sr-only">{item.label}</span>
      ) : (
        <span className="min-w-0 flex-1 overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none">
          <span
            className={cn(
              "block truncate text-sm whitespace-nowrap",
              active ? "font-medium text-foreground" : "font-medium",
            )}
          >
            {item.label}
          </span>
          {navHint ? (
            <span className="mt-0.5 block captain-type-meta text-muted-foreground/80">
              {navHint}
            </span>
          ) : null}
        </span>
      )}
    </>
  );
}

export function SidebarNavLink({
  item,
  active,
  isCollapsed,
  navHint,
}: SidebarNavLinkProps) {
  const hasMeta = !isCollapsed && Boolean(navHint);

  // Icon column stays fixed in both states — no nested pl-* indent on the
  // whole row (that shifted child icons off the shared vertical rail).
  const linkClassName = cn(
    "captain-sidebar-nav-item group relative flex text-sm",
    isCollapsed ? "mx-auto size-10 justify-center gap-0 px-0" : "gap-2.5",
    hasMeta ? "items-start" : "items-center",
    "text-muted-foreground hover:text-foreground",
    active && "text-foreground",
  );

  const link = (
    <Link
      href={item.href}
      data-collapsed={isCollapsed ? "true" : undefined}
      data-has-meta={hasMeta ? "true" : undefined}
      className={linkClassName}
      aria-current={active ? "page" : undefined}
    >
      <SidebarNavLinkContent
        item={item}
        active={active}
        isCollapsed={isCollapsed}
        navHint={navHint}
      />
    </Link>
  );

  if (!isCollapsed) return link;

  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipContent variant="panel" side="right" sideOffset={10}>
        <span className="text-sm font-medium">{item.label}</span>
        {navHint ? (
          <span className="captain-type-meta text-muted-foreground">
            {navHint}
          </span>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}
