"use client";

import { ChevronDown } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SUPPORTED_CURRENCIES } from "@/lib/captain/fx/fx-shared";
import { cn } from "@/lib/utils";

import {
  PROFILE_POPUP_CONTENT_CLASS,
  PROFILE_POPUP_ITEM_CLASS,
  PROFILE_POPUP_TRIGGER_CLASS,
} from "./profile-popup-shared";

type ProfileCurrencySelectProps = {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  "aria-label"?: string;
};

/**
 * Portaled currency popup — same family as Profile language.
 * Native select would clip inside the settings panel overflow.
 */
export function ProfileCurrencySelect({
  id,
  value,
  onChange,
  disabled,
  "aria-label": ariaLabel,
}: ProfileCurrencySelectProps) {
  return (
    <div className="inline-flex w-full min-w-0 sm:ml-auto sm:w-[8.5rem]">
      <DropdownMenu>
        <DropdownMenuTrigger
          id={id}
          disabled={disabled}
          aria-label={ariaLabel ? `${ariaLabel}: ${value}` : undefined}
          className={cn(PROFILE_POPUP_TRIGGER_CLASS, "font-mono uppercase")}
        >
          <span className="min-w-0 truncate">{value}</span>
          <ChevronDown
            className="size-3.5 shrink-0 text-muted-foreground"
            strokeWidth={1.75}
            aria-hidden
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className={PROFILE_POPUP_CONTENT_CLASS}
        >
          <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
            {SUPPORTED_CURRENCIES.map((code) => (
              <DropdownMenuRadioItem
                key={code}
                value={code}
                className={PROFILE_POPUP_ITEM_CLASS}
              >
                <span className="font-mono uppercase">{code}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
