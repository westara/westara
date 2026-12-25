"use client";

import { Check } from "lucide-react";

import {
  evaluatePasswordRequirements,
  type PasswordRequirementId,
} from "@/lib/auth/password-policy-shared";
import { cn } from "@/lib/utils";

export type PasswordRequirementsLabels = Record<PasswordRequirementId, string>;

export const PASSWORD_REQUIREMENTS_LIST_ID = "password-requirements";

type PasswordRequirementsChecklistProps = {
  password: string;
  email?: string;
  labels: PasswordRequirementsLabels;
  /** Accessible name for the list. */
  ariaLabel: string;
  /** DOM id for aria-describedby on the password input. */
  id?: string;
  className?: string;
};

/**
 * Quiet live password rules under new-password fields.
 * Unmet = muted disc; met = soft emerald check. Hidden until the user types.
 */
export function PasswordRequirementsChecklist({
  password,
  email,
  labels,
  ariaLabel,
  id = PASSWORD_REQUIREMENTS_LIST_ID,
  className,
}: PasswordRequirementsChecklistProps) {
  if (!password) return null;

  const items = evaluatePasswordRequirements(password, { email });
  const allMet = items.every((item) => item.met);

  return (
    <ul
      id={id}
      className={cn("auth-password-reqs", className)}
      aria-label={ariaLabel}
      aria-live="polite"
      data-all-met={allMet ? "true" : "false"}
    >
      {items.map((item) => (
        <li
          key={item.id}
          className={cn(
            "auth-password-req",
            item.met ? "auth-password-req--met" : "auth-password-req--pending",
          )}
          data-met={item.met ? "true" : "false"}
        >
          <span className="auth-password-req-icon" aria-hidden>
            {item.met ? (
              <Check className="size-3" strokeWidth={2.5} />
            ) : (
              <span className="auth-password-req-dot" />
            )}
          </span>
          <span className="auth-password-req-label">{labels[item.id]}</span>
        </li>
      ))}
    </ul>
  );
}
