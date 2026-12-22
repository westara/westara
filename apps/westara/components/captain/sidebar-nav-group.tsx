"use client";

import { usePathname, useSearchParams } from "next/navigation";

import { SidebarNavLink } from "@/components/captain/sidebar-nav-link";
import { useNavHintForHref } from "@/hooks/use-nav-hint-for-href";
import {
  type CaptainNavGroup,
  isCaptainNavActive,
} from "@/lib/captain/nav/captain-nav";
import { isRadarNavHref } from "@/lib/captain/radar/radar-preview-access-shared";
import { cn } from "@/lib/utils";

type SidebarNavGroupProps = {
  group: CaptainNavGroup;
  groupIndex: number;
  isCollapsed: boolean;
  showNavHints?: boolean;
};

export function SidebarNavGroup({
  group,
  groupIndex,
  isCollapsed,
  showNavHints = false,
}: SidebarNavGroupProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const navHintForHref = useNavHintForHref();

  return (
    <section
      aria-label={group.label}
      className={cn(
        "space-y-0.5",
        isCollapsed &&
          groupIndex > 0 &&
          "border-t border-[var(--border-80)]/40 pt-2.5",
        !isCollapsed &&
          groupIndex > 0 &&
          "border-t border-[var(--border-80)]/35 pt-2",
      )}
    >
      {group.label ? (
        <p
          className={cn(
            "captain-sidebar-section-label mb-1 px-3 transition-[max-height,opacity,margin] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
            isCollapsed
              ? "pointer-events-none m-0 max-h-0 overflow-hidden opacity-0"
              : "max-h-10 opacity-100",
          )}
        >
          {group.label}
        </p>
      ) : null}
      <div className="space-y-0.5">
        {group.items
          .filter((item) => !isRadarNavHref(item.href))
          .map((item) => (
            <SidebarNavLink
              key={item.href}
              item={item}
              active={isCaptainNavActive(pathname, item, search)}
              isCollapsed={isCollapsed}
              navHint={showNavHints ? navHintForHref(item.href) : undefined}
            />
          ))}
      </div>
    </section>
  );
}
