/**
 * Shared presentation tokens for login / sign-up / verify-email conversion forms.
 * One language: gold primary CTA, gold/muted text links, readable field errors.
 */

import { cn } from "@/lib/utils";

/** Field-level validation (mobile meta floor ≥13px). */
export const AUTH_FIELD_ERROR_CLASS = "text-sm leading-snug text-destructive";

/** Secondary navigation between auth modes (magic ↔ password, create account). */
export const AUTH_TEXT_LINK_GOLD_CLASS =
  "captain-touch font-medium text-[var(--captain-gold-dim)] underline-offset-2 transition-colors hover:text-[var(--captain-gold)] hover:underline";

/** Quiet text actions (use password instead, back to sign-in). */
export const AUTH_TEXT_LINK_MUTED_CLASS =
  "captain-touch text-sm text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline";

/** Button styled as muted text link (switch views without navigation). */
export const AUTH_TEXT_LINK_BUTTON_MUTED_CLASS = cn(
  AUTH_TEXT_LINK_MUTED_CLASS,
  "rounded-md px-0.5 py-1",
);

/** Button styled as gold text link. */
export const AUTH_TEXT_LINK_BUTTON_GOLD_CLASS = cn(
  AUTH_TEXT_LINK_GOLD_CLASS,
  "rounded-md px-0.5 py-1 text-sm",
);

/** Centered row for secondary text actions under the primary CTA. */
export const AUTH_SECONDARY_ACTION_ROW_CLASS =
  "mt-4 text-center text-sm leading-relaxed text-muted-foreground";
