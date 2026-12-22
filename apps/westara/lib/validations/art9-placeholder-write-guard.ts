import { z } from "zod";

import {
  ASK_PROTECTED_PLACEHOLDER_CATEGORY_ERROR,
  isAskProtectedPlaceholderLabel,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";

function isArt9PlaceholderWrite(value: string): boolean {
  return isAskProtectedPlaceholderLabel(value);
}

/** Budget / rule category field (stored canonical or custom label). */
export function art9GuardedCategorySchema(maxLen = 128) {
  return z
    .string()
    .trim()
    .min(1)
    .max(maxLen)
    .refine((value) => !isArt9PlaceholderWrite(value), {
      message: ASK_PROTECTED_PLACEHOLDER_CATEGORY_ERROR,
    });
}

/** Custom category label (shorter cap). */
export function art9GuardedCustomLabelSchema(maxLen = 48) {
  return art9GuardedCategorySchema(maxLen);
}

/** Rule payeeContains must not be an Ask placeholder either. */
export function art9GuardedPayeeContainsSchema(maxLen = 64) {
  return z
    .string()
    .trim()
    .min(2)
    .max(maxLen)
    .refine((value) => !isArt9PlaceholderWrite(value), {
      message: ASK_PROTECTED_PLACEHOLDER_CATEGORY_ERROR,
    });
}

/** Optional nullable category on contracts. */
export function art9GuardedOptionalNullableCategorySchema(maxLen = 128) {
  return z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .refine((value) => value == null || !isArt9PlaceholderWrite(value), {
      message: ASK_PROTECTED_PLACEHOLDER_CATEGORY_ERROR,
    });
}

/** Contract display name — same placeholder strings must not be stored. */
export function art9GuardedContractDisplayNameSchema(maxLen = 200) {
  return z
    .string()
    .trim()
    .min(1)
    .max(maxLen)
    .refine((value) => !isArt9PlaceholderWrite(value), {
      message: ASK_PROTECTED_PLACEHOLDER_CATEGORY_ERROR,
    });
}

export function refinePatchCategoryNotPlaceholder(
  category: string | null | undefined,
): boolean {
  return category == null || !isArt9PlaceholderWrite(category);
}

export function refinePatchBodyCategoryNotPlaceholder(body: {
  category?: string | null;
}): boolean {
  return refinePatchCategoryNotPlaceholder(body.category);
}

export const art9PatchCategoryRefine = {
  refine: refinePatchBodyCategoryNotPlaceholder,
  message: ASK_PROTECTED_PLACEHOLDER_CATEGORY_ERROR,
  path: ["category"] as const,
};

export function refinePatchPayeeContainsNotPlaceholder(
  payeeContains: string | null | undefined,
): boolean {
  return payeeContains == null || !isArt9PlaceholderWrite(payeeContains);
}

export function refinePatchBodyPayeeContainsNotPlaceholder(body: {
  payeeContains?: string | null;
}): boolean {
  return refinePatchPayeeContainsNotPlaceholder(body.payeeContains);
}

export const art9PatchPayeeContainsRefine = {
  refine: refinePatchBodyPayeeContainsNotPlaceholder,
  message: ASK_PROTECTED_PLACEHOLDER_CATEGORY_ERROR,
  path: ["payeeContains"] as const,
};
