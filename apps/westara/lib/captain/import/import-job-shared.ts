/** Client-safe import job helpers — no database imports. */

import type { ImportJobPayload } from "@/lib/captain/core/types";

export function parseImportJobPayload(
  errors: unknown,
): ImportJobPayload | null {
  if (!errors || typeof errors !== "object" || Array.isArray(errors)) {
    if (Array.isArray(errors) && errors.length > 0) {
      return { error: "Import failed", preview: undefined };
    }
    return null;
  }
  return errors as ImportJobPayload;
}
