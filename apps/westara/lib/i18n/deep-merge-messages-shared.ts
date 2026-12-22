/**
 * Deep-merge plain message objects (next-intl catalogs / overlays).
 * Arrays and non-plain objects are replaced, not concatenated.
 */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    value != null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

/** Merge `patch` into `base` (patch wins on leaves). Does not mutate inputs. */
export function deepMergeMessages(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, patchValue] of Object.entries(patch)) {
    const baseValue = out[key];
    if (isPlainObject(baseValue) && isPlainObject(patchValue)) {
      out[key] = deepMergeMessages(baseValue, patchValue);
    } else {
      out[key] = patchValue;
    }
  }
  return out;
}
