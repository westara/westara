"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type CaptainPageMenuItem = {
  id: string;
  label: string;
  icon?: LucideIcon;
  href?: string;
  external?: boolean;
  onSelect?: () => void;
  disabled?: boolean;
};

type CaptainPageOverflowMenuProps = {
  items: CaptainPageMenuItem[];
  label?: string;
};

export function CaptainPageOverflowMenu({
  items,
  label = "More actions",
}: CaptainPageOverflowMenuProps) {
  if (items.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        aria-label={label}
        render={<CaptainGhostOverflowButton />}
      />
      <DropdownMenuContent align="end" className="min-w-[10rem]">
        <DropdownMenuGroup>
          {items.map((item) => {
            const Icon = item.icon;

            if (item.onSelect) {
              return (
                <DropdownMenuItem
                  key={item.id}
                  disabled={item.disabled}
                  onClick={() => item.onSelect?.()}
                >
                  {Icon ? (
                    <Icon className="size-4 opacity-70" aria-hidden />
                  ) : null}
                  {item.label}
                </DropdownMenuItem>
              );
            }

            if (!item.href) return null;

            if (item.external) {
              return (
                <DropdownMenuItem
                  key={item.id}
                  disabled={item.disabled}
                  render={
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={item.label}
                    />
                  }
                >
                  {Icon ? (
                    <Icon className="size-4 opacity-70" aria-hidden />
                  ) : null}
                  {item.label}
                </DropdownMenuItem>
              );
            }

            return (
              <DropdownMenuItem
                key={item.id}
                disabled={item.disabled}
                render={<Link href={item.href} />}
              >
                {Icon ? (
                  <Icon className="size-4 opacity-70" aria-hidden />
                ) : null}
                {item.label}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
