"use client";

import type { LucideIcon } from "lucide-react";
import { Cable } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type AccountConnectionItem = {
  id: string;
  href: string;
  label: string;
  icon: LucideIcon;
  testId?: string;
};

type AccountConnectionsMenuProps = {
  variant: "sheet" | "dropdown";
  items: AccountConnectionItem[];
  onNavigate?: () => void;
  menuItemClassName: string;
  sheetItemClassName: string;
  sheetLabelClassName: string;
};

/**
 * Integrationen and Verbundene Apps (Daten importieren is a main-menu row).
 * Desktop is a flyout. The phone sheet lists the rows under a label
 * because a nested menu inside the sheet is a second scroll.
 */
export function AccountConnectionsMenu({
  variant,
  items,
  onNavigate,
  menuItemClassName,
  sheetItemClassName,
  sheetLabelClassName,
}: AccountConnectionsMenuProps) {
  const t = useTranslations("nav.items");
  if (items.length === 0) return null;

  if (variant === "sheet") {
    return (
      <li className="pt-3" data-testid="captain-account-menu-connections">
        <p className={sheetLabelClassName}>{t("connections")}</p>
        <ul className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className={sheetItemClassName}
                  data-testid={item.testId}
                  onClick={onNavigate}
                >
                  <Icon className="size-[1.125rem] shrink-0 text-muted-foreground" />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </li>
    );
  }

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        className={cn(menuItemClassName, "w-full")}
        data-testid="captain-account-menu-connections"
      >
        <Cable className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">{t("connections")}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        side="right"
        sideOffset={8}
        align="start"
        className={cn(
          "captain-sidebar-menu captain-account-menu z-50 min-w-[13.75rem] rounded-[calc(var(--radius)*1.15)] p-1.5",
          "shadow-[var(--shadow-elevated)]",
        )}
        data-testid="captain-account-menu-connections-flyout"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <DropdownMenuItem
              key={item.id}
              className={menuItemClassName}
              render={<Link href={item.href} />}
              data-testid={item.testId}
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
