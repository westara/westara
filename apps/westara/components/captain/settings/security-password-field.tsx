"use client";

import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { cn } from "@/lib/utils";

export const SECURITY_SHEET_FIELD =
  "captain-input h-11 min-h-11 sm:h-10 sm:min-h-10";

/** Password in a sheet on the Security page. */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
  showLabel,
  hideLabel,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
  showLabel: string;
  hideLabel: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <PasswordInput
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        className={cn(SECURITY_SHEET_FIELD, error && "border-destructive/60")}
        showLabel={showLabel}
        hideLabel={hideLabel}
      />
      {error ? (
        <p className="captain-type-meta text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
