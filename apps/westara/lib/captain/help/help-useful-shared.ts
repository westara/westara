import { z } from "zod";

/** FAQ guide thumbs — must match `help_article_votes.value` CHECK. */
export const HELP_USEFUL_VALUES = ["yes", "no"] as const;

export type HelpUsefulValue = (typeof HELP_USEFUL_VALUES)[number];

/** Stable FAQ item ids (kebab-case); keep in sync with migration CHECK. */
export const HELP_USEFUL_ITEM_ID_MAX = 128;

/**
 * FAQ item ids from marketing-shared help content are kebab-case slugs
 * (e.g. `start-setup-order`). Allow a narrow charset to reject junk.
 */
const HELP_ITEM_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/;

export function isHelpUsefulValue(value: string): value is HelpUsefulValue {
  return value === "yes" || value === "no";
}

export function isHelpUsefulItemId(value: string): boolean {
  if (value.length === 0 || value.length > HELP_USEFUL_ITEM_ID_MAX) {
    return false;
  }
  return HELP_ITEM_ID_PATTERN.test(value);
}

export const helpUsefulSubmitSchema = z.object({
  itemId: z
    .string()
    .trim()
    .min(1, "ITEM_ID_REQUIRED")
    .max(HELP_USEFUL_ITEM_ID_MAX, "ITEM_ID_TOO_LONG")
    .refine(isHelpUsefulItemId, { message: "ITEM_ID_INVALID" }),
  value: z.enum(HELP_USEFUL_VALUES),
});

export type HelpUsefulSubmitInput = z.infer<typeof helpUsefulSubmitSchema>;

/** Session cache key for optimistic same-tab UX (not source of truth). */
export function helpUsefulSessionStorageKey(itemId: string): string {
  return `captain.help.useful.${itemId}`;
}
