"use client";

import { ChevronDown } from "lucide-react";
import type { BookingBankDetails as Details } from "@/lib/captain/budget/booking-bank-details-shared";
import { cn } from "@/lib/utils";

/** Arrow that opens the bank's own text under a booking. */
export function BookingBankDetailsToggle({
  open,
  controls,
  label,
  onToggle,
  className,
}: {
  open: boolean;
  controls: string;
  label: string;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      aria-label={label}
      className={cn(
        "captain-focus-ring inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground",
        className,
      )}
      onClick={(event) => {
        // The row behind it opens the booking.
        event.stopPropagation();
        onToggle();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <ChevronDown
        className={cn(
          "size-4 transition-transform motion-reduce:transition-none",
          open && "rotate-180",
        )}
        aria-hidden
      />
    </button>
  );
}

export function BookingBankDetails({
  id,
  details,
  labels,
  importLabel,
  className,
}: {
  id?: string;
  details: Details;
  labels: {
    originalPayeeLabel: string;
    bankMemoLabel: string;
    importNoteLabel: string;
  };
  importLabel?: string | null;
  className?: string;
}) {
  const rows: { label: string; lines: string[] }[] = [];
  if (details.bankName) {
    rows.push({ label: labels.originalPayeeLabel, lines: [details.bankName] });
  }
  if (details.purposeLines.length > 0) {
    rows.push({ label: labels.bankMemoLabel, lines: details.purposeLines });
  }
  const imported = importLabel?.trim();
  if (imported) rows.push({ label: labels.importNoteLabel, lines: [imported] });
  return (
    <dl
      id={id}
      className={cn(
        "m-0 grid gap-x-6 gap-y-1.5 captain-type-meta sm:grid-cols-[max-content_minmax(0,1fr)]",
        className,
      )}
    >
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd
            className="m-0 min-w-0 whitespace-pre-line break-words text-foreground"
            translate="no"
          >
            {row.lines.join("\n")}
          </dd>
        </div>
      ))}
    </dl>
  );
}
