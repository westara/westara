"use client";

import { ChevronDown } from "lucide-react";
import { useMemo, useSyncExternalStore } from "react";

import { useProfileCopy } from "@/hooks/use-profile-copy";
import {
  FALLBACK_IANA_TIMEZONES,
  getSupportedIanaTimezones,
  groupTimezonesByRegion,
  timezoneSelectOptions,
} from "@/lib/captain/profile/timezone-shared";
import { cn } from "@/lib/utils";

type TimezoneSelectProps = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  selectClassName?: string;
};

/** No-op: Intl timezone catalog is static per runtime. */
function subscribeTimezoneCatalog() {
  return () => {};
}

/**
 * IANA timezone select. Native list — IANA is too large for a radio popup.
 * Profile panel overflow is visible so the picker is not clipped.
 *
 * Node and browsers disagree on `Intl.supportedValuesOf("timeZone")`.
 * Server + hydrate use the curated fallback; after hydration the client
 * snapshot expands to the full runtime catalog (useSyncExternalStore).
 */
export function TimezoneSelect({
  id,
  value,
  onChange,
  className,
  selectClassName,
}: TimezoneSelectProps) {
  const copy = useProfileCopy();
  const catalog = useSyncExternalStore(
    subscribeTimezoneCatalog,
    getSupportedIanaTimezones,
    () => FALLBACK_IANA_TIMEZONES,
  );

  const groups = useMemo(() => {
    const options = timezoneSelectOptions(value, catalog);
    const inCatalog = options.filter((zone) => catalog.includes(zone));
    const legacy = options.filter((zone) => !catalog.includes(zone));
    const grouped = groupTimezonesByRegion(inCatalog);
    if (legacy.length === 0) return grouped;
    return [
      {
        region: copy.timezone.savedValue,
        zones: [...legacy].sort((a, b) => a.localeCompare(b, "en")),
      },
      ...grouped,
    ];
  }, [catalog, copy.timezone.savedValue, value]);

  return (
    <div
      className={cn(
        "relative inline-flex w-full min-w-0 items-center",
        className,
      )}
    >
      <select
        id={id}
        className={cn(
          "captain-select captain-timezone-select captain-focus-ring captain-touch h-10 min-h-10 w-full",
          "appearance-none rounded-md border border-input bg-background py-0 pl-3 pr-9 text-sm leading-10",
          selectClassName,
        )}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {groups.map((group) => (
          <optgroup key={group.region} label={group.region}>
            {group.zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll("_", " ")}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        strokeWidth={1.75}
        aria-hidden
      />
    </div>
  );
}
