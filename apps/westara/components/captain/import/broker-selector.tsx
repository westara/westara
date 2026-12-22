"use client";

import { ChevronDown } from "lucide-react";

import {
  PROFILE_POPUP_CONTENT_CLASS,
  PROFILE_POPUP_ITEM_CLASS,
  PROFILE_POPUP_TRIGGER_CLASS,
} from "@/components/captain/settings/profile-popup-shared";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { useImportCopy } from "@/hooks/use-import-copy";
import {
  BROKER_PRESETS,
  type BrokerPresetId,
  brokerAcceptExtensions,
} from "@/lib/captain/import/parsers/broker-presets-shared";
import { cn } from "@/lib/utils";

type BrokerSelectorProps = {
  value: BrokerPresetId;
  onChange: (value: BrokerPresetId) => void;
  disabled?: boolean;
  className?: string;
};

export function BrokerSelector({
  value,
  onChange,
  disabled,
  className,
}: BrokerSelectorProps) {
  const copy = useImportCopy();
  const activePreset =
    BROKER_PRESETS.find((preset) => preset.id === value) ?? BROKER_PRESETS[0];
  const activeLabel = `${copy.brokerLabel(activePreset.id)}${
    activePreset.id !== "auto" ? ` (${activePreset.formats.join(", ")})` : ""
  }`;

  return (
    <div className={cn("space-y-2", className)}>
      <Label
        htmlFor="broker-preset-select"
        className="captain-type-meta font-medium text-muted-foreground"
      >
        {copy.brokerSelector.label}
      </Label>
      <div className="flex items-center gap-2">
        {value === "robinhood" ? (
          <span
            className="inline-flex size-6 shrink-0 rounded-md border border-border/50 bg-white bg-contain bg-center bg-no-repeat"
            style={{
              backgroundImage: 'url("/institutions/robinhood-mark.svg")',
            }}
            aria-hidden
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <DropdownMenu>
            <DropdownMenuTrigger
              id="broker-preset-select"
              data-testid="broker-preset-select"
              disabled={disabled}
              aria-label={`${copy.brokerSelector.label}: ${activeLabel}`}
              className={cn(
                PROFILE_POPUP_TRIGGER_CLASS,
                "h-11 min-h-11 rounded-lg border-border/65 bg-background px-3.5 text-base sm:h-10 sm:min-h-10 sm:text-sm dark:bg-[var(--surface-2)]",
              )}
            >
              <span className="min-w-0 truncate">{activeLabel}</span>
              <ChevronDown
                className="size-4 shrink-0 text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={6}
              collisionPadding={8}
              className={cn(
                PROFILE_POPUP_CONTENT_CLASS,
                "w-(--anchor-width) min-w-[14rem] max-w-[calc(100vw-2rem)]",
              )}
            >
              <DropdownMenuRadioGroup
                value={value}
                onValueChange={(next) => onChange(next as BrokerPresetId)}
              >
                {BROKER_PRESETS.map((preset) => (
                  <DropdownMenuRadioItem
                    key={preset.id}
                    value={preset.id}
                    className={PROFILE_POPUP_ITEM_CLASS}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {copy.brokerLabel(preset.id)}
                    </span>
                    {preset.id !== "auto" ? (
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {preset.formats.join(", ")}
                      </span>
                    ) : null}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {value !== "auto" ? (
        <p className="captain-type-meta text-muted-foreground">
          {copy.brokerSelector.accepts(brokerAcceptExtensions(value))}
        </p>
      ) : null}
      {value === "robinhood" ? (
        <p className="captain-type-meta text-pretty text-muted-foreground">
          <span className="font-medium text-foreground">
            {copy.brokerLabel("robinhood")}
          </span>
          {` — ${copy.brokerHint("robinhood") ?? ""}`}
        </p>
      ) : null}
    </div>
  );
}
