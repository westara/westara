"use client";

import { type ReactNode, useId } from "react";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type PlatformRuntimeChoiceLabels = {
  onOps: string;
  offOps: string;
  envDefault: string;
  effectiveOn: string;
  effectiveOff: string;
  choiceInherit: string;
  choiceOn: string;
  choiceOff: string;
};

export function PlatformRuntimeFlagRow({
  label,
  title,
  value,
  effective,
  hardOff,
  hardOffLabel = "Env hard-off",
  onChange,
  disabled,
  choiceLabels,
}: {
  label: string;
  title?: string;
  value: boolean | null;
  effective: boolean;
  hardOff?: boolean;
  hardOffLabel?: string;
  onChange: (next: boolean | null) => void;
  disabled?: boolean;
  /**
   * Override one or more Default / On / Off chips.
   * Omitted keys stay the English sibling labels.
   */
  choiceLabels?: Partial<PlatformRuntimeChoiceLabels>;
}) {
  const labelId = useId();
  const draftLabel =
    value === true
      ? (choiceLabels?.onOps ?? "On (Ops)")
      : value === false
        ? (choiceLabels?.offOps ?? "Off (Ops)")
        : (choiceLabels?.envDefault ?? "Env / default");
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[var(--ops-border)] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p
          id={labelId}
          className="text-sm font-medium text-[var(--ops-fg)]"
          title={title}
        >
          {label}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <OpsMetricChip>{draftLabel}</OpsMetricChip>
          <StatusPill
            status={effective ? "enabled" : "disabled"}
            label={
              effective
                ? (choiceLabels?.effectiveOn ?? "Effective on")
                : (choiceLabels?.effectiveOff ?? "Effective off")
            }
          />
          {hardOff ? <StatusPill status="warn" label={hardOffLabel} /> : null}
        </div>
      </div>
      <fieldset
        className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0"
        aria-labelledby={labelId}
        aria-busy={disabled || undefined}
      >
        <Button
          type="button"
          size="sm"
          variant={value === null ? "secondary" : "outline"}
          disabled={disabled}
          aria-pressed={value === null}
          onClick={() => onChange(null)}
        >
          {choiceLabels?.choiceInherit ?? "Default"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={value === true ? "secondary" : "outline"}
          disabled={disabled || hardOff}
          aria-pressed={value === true}
          onClick={() => onChange(true)}
        >
          {choiceLabels?.choiceOn ?? "On"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={value === false ? "secondary" : "outline"}
          disabled={disabled || hardOff}
          aria-pressed={value === false}
          onClick={() => onChange(false)}
        >
          {choiceLabels?.choiceOff ?? "Off"}
        </Button>
      </fieldset>
    </div>
  );
}

export function PlatformRuntimeNumField({
  id,
  label,
  value,
  placeholder,
  onChange,
  disabled,
  step = "1",
  hint,
}: {
  id: string;
  label: string;
  value: number | null;
  placeholder?: string;
  onChange: (n: number | null) => void;
  disabled?: boolean;
  step?: string;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm text-[var(--ops-muted)]">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        step={step}
        disabled={disabled}
        className="font-mono text-sm"
        placeholder={placeholder ?? "Env / default"}
        value={value ?? ""}
        onChange={(e) => {
          const raw = e.target.value.trim();
          if (!raw) {
            onChange(null);
            return;
          }
          const n = Number(raw);
          onChange(Number.isFinite(n) ? n : null);
        }}
      />
      {hint ? (
        <p className="text-sm leading-snug text-[var(--ops-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

export function PlatformRuntimeSectionHeading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-medium uppercase tracking-wide text-[var(--ops-muted)]">
        {title}
      </h3>
      {children ? (
        <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
          {children}
        </p>
      ) : null}
    </div>
  );
}
