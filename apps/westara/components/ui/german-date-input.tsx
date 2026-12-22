"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "next-intl";
import { useId, useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatIsoDateForLocaleInput,
  localeDatePlaceholder,
  maskLocaleDateInput,
  parseLocaleDateInput,
} from "@/lib/captain/core/date-input-shared";
import {
  buildCalendarMonthGrid,
  type CalendarMonth,
  calendarMonthFromIso,
  calendarMonthTitle,
  calendarWeekdayLabels,
  calendarWeekStartsOn,
  isoDateToday,
  shiftCalendarMonth,
} from "@/lib/captain/core/date-picker-calendar-shared";
import { toCaptainUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { cn } from "@/lib/utils";

type LocaleDateInputProps = {
  id?: string;
  value: string;
  onChange: (isoDate: string) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  /** Width/layout for the wrapping control (input className stays on the field). */
  wrapperClassName?: string;
  "aria-label"?: string;
  /** Intl locale for display + typed parsing — defaults to UI format locale. */
  formatLocale?: string;
};

function DateCalendarPanel({
  month,
  selectedIso,
  todayIso,
  formatLocale,
  previousMonthLabel,
  nextMonthLabel,
  onMonthChange,
  onSelect,
}: {
  month: CalendarMonth;
  selectedIso: string;
  todayIso: string;
  formatLocale: string;
  previousMonthLabel: string;
  nextMonthLabel: string;
  onMonthChange: (next: CalendarMonth) => void;
  onSelect: (iso: string) => void;
}) {
  const weekStartsOn = calendarWeekStartsOn(formatLocale);
  const weekdayLabels = calendarWeekdayLabels(formatLocale, weekStartsOn);
  const days = buildCalendarMonthGrid(month, weekStartsOn);

  return (
    <div className="p-1.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <button
          type="button"
          className={cn(
            "inline-flex size-8 items-center justify-center rounded-[calc(var(--radius)*0.85)]",
            "text-muted-foreground transition-colors hover:bg-[var(--surface-subtle)] hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/30",
          )}
          aria-label={previousMonthLabel}
          onClick={() => onMonthChange(shiftCalendarMonth(month, -1))}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <p className="min-w-0 flex-1 text-center text-sm font-medium tracking-tight">
          {calendarMonthTitle(month, formatLocale)}
        </p>
        <button
          type="button"
          className={cn(
            "inline-flex size-8 items-center justify-center rounded-[calc(var(--radius)*0.85)]",
            "text-muted-foreground transition-colors hover:bg-[var(--surface-subtle)] hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/30",
          )}
          aria-label={nextMonthLabel}
          onClick={() => onMonthChange(shiftCalendarMonth(month, 1))}
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {weekdayLabels.map((label, index) => (
          <div
            key={`${weekStartsOn}-${index}`}
            className="captain-type-chrome py-1 text-center text-muted-foreground"
            aria-hidden
          >
            {label}
          </div>
        ))}
        {days.map((cell) => {
          const selected = cell.iso === selectedIso;
          const isToday = cell.iso === todayIso;
          return (
            <button
              key={cell.iso}
              type="button"
              aria-label={formatIsoDateForLocaleInput(cell.iso, formatLocale)}
              aria-pressed={selected}
              aria-current={isToday ? "date" : undefined}
              className={cn(
                "inline-flex size-9 items-center justify-center rounded-md text-sm tabular-nums",
                "transition-colors duration-captain-whisper ease-captain-calm",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/30",
                cell.inMonth ? "text-foreground" : "text-muted-foreground/45",
                selected
                  ? "bg-[var(--captain-gold-cta)] font-medium text-[var(--captain-on-gold)]"
                  : "hover:bg-[var(--surface-subtle)]",
                isToday &&
                  !selected &&
                  "ring-1 ring-inset ring-[var(--captain-gold)]/35",
              )}
              onClick={() => onSelect(cell.iso)}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function LocaleDateInput({
  id,
  value,
  onChange,
  disabled = false,
  required = false,
  className,
  wrapperClassName,
  "aria-label": ariaLabel,
  formatLocale: formatLocaleProp,
}: LocaleDateInputProps) {
  const uiFormatLocale = useFormatLocale();
  const uiLocale = useLocale();
  const formatLocale = formatLocaleProp ?? uiFormatLocale;
  const uiIsGerman = toCaptainUiLocale(uiLocale) === "de";
  const calendarId = useId();
  const [editingValue, setEditingValue] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState<CalendarMonth>(() =>
    calendarMonthFromIso(value),
  );
  const display =
    editingValue ?? formatIsoDateForLocaleInput(value, formatLocale);
  const placeholder = localeDatePlaceholder(formatLocale);
  const todayIso = isoDateToday();

  function closeCalendar() {
    setCalendarOpen(false);
  }

  function handleOpenChange(open: boolean) {
    if (open) {
      setVisibleMonth(calendarMonthFromIso(value));
    }
    setCalendarOpen(open);
  }

  function handleTextChange(nextRaw: string) {
    closeCalendar();
    const masked = maskLocaleDateInput(nextRaw, formatLocale);
    setEditingValue(masked);
    if (!masked.trim()) {
      if (!required) onChange("");
      return;
    }
    const iso = parseLocaleDateInput(masked, formatLocale);
    if (iso) onChange(iso);
  }

  function handleBlur() {
    const trimmed = display.trim();
    if (!trimmed) {
      if (!required) onChange("");
      setEditingValue(null);
      return;
    }
    const iso = parseLocaleDateInput(display, formatLocale);
    if (iso) onChange(iso);
    setEditingValue(null);
  }

  function handleSelect(iso: string) {
    setEditingValue(null);
    onChange(iso);
    closeCalendar();
  }

  return (
    <div className={cn("relative w-full min-w-0", wrapperClassName)}>
      <input
        id={id}
        type="text"
        data-slot="input"
        inputMode="numeric"
        lang={formatLocale}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-label={ariaLabel ?? (uiIsGerman ? "Datum" : "Date")}
        required={required}
        disabled={disabled}
        value={display}
        onChange={(event) => handleTextChange(event.target.value)}
        onPointerDown={closeCalendar}
        onFocus={closeCalendar}
        onBlur={handleBlur}
        className={cn("w-full min-w-0 pr-10", className)}
      />
      <Popover open={calendarOpen} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          type="button"
          disabled={disabled}
          aria-label={uiIsGerman ? "Kalender öffnen" : "Open calendar"}
          aria-haspopup="dialog"
          aria-expanded={calendarOpen}
          aria-controls={calendarOpen ? calendarId : undefined}
          className={cn(
            "absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-[calc(var(--radius)*0.85)]",
            "text-muted-foreground transition-colors hover:bg-[var(--surface-subtle)] hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/30",
            "aria-expanded:bg-[var(--surface-subtle)] aria-expanded:text-foreground",
            disabled && "pointer-events-none opacity-50",
          )}
        >
          <Calendar className="size-4" aria-hidden />
        </PopoverTrigger>
        <PopoverContent
          id={calendarId}
          align="end"
          side="bottom"
          sideOffset={6}
          aria-label={uiIsGerman ? "Kalender" : "Calendar"}
          className="w-auto min-w-[17.5rem] p-0"
        >
          <DateCalendarPanel
            month={visibleMonth}
            selectedIso={value}
            todayIso={todayIso}
            formatLocale={formatLocale}
            previousMonthLabel={
              uiIsGerman ? "Vorheriger Monat" : "Previous month"
            }
            nextMonthLabel={uiIsGerman ? "Nächster Monat" : "Next month"}
            onMonthChange={setVisibleMonth}
            onSelect={handleSelect}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** @deprecated Use `LocaleDateInput`. */
export const GermanDateInput = LocaleDateInput;
