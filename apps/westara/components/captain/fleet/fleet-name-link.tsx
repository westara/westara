"use client";

import { useFleetCopy } from "@/hooks/use-fleet-copy";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

type FleetNameLinkProps = {
  row: FleetRow;
  onEditPosition?: (row: FleetRow) => void;
  className?: string;
  /** `whisper` is the meta subline. `beside` sits on the ticker line. */
  tone?: "table" | "whisper" | "beside";
  /** Override holdings.name (catalog company name when the book label is the ticker). */
  label?: string;
};

export function FleetNameLink({
  row,
  onEditPosition,
  className,
  tone = "table",
  label: labelOverride,
}: FleetNameLinkProps) {
  const fleetCopy = useFleetCopy();
  const label = labelOverride?.trim() || row.name?.trim() || "—";
  const baseClass = cn(
    "truncate text-left text-muted-foreground",
    tone === "whisper" && "block max-w-full captain-type-meta",
    tone === "beside" && "inline min-w-0 max-w-full text-sm font-normal",
    tone === "table" && "block max-w-[160px] text-sm",
    className,
  );

  if (!onEditPosition) {
    return (
      <span className={baseClass} title={label}>
        {label}
      </span>
    );
  }

  return (
    <button
      type="button"
      className={cn(
        baseClass,
        "captain-focus-ring rounded-sm underline-offset-2 hover:text-foreground hover:underline",
      )}
      title={label}
      aria-label={fleetCopy.table.editNicknameAria(row.symbol)}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onEditPosition(row);
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {label}
    </button>
  );
}
