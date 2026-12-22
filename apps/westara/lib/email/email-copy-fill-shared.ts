/**
 * Placeholder fill for transactional email copy packs.
 * Templates use `{name}` tokens. Callers escape values for HTML first.
 */

const PLACEHOLDER = /\{(\w+)\}/g;

/** Replace `{key}` tokens. Unknown tokens stay as written. */
export function fillEmailCopy(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(PLACEHOLDER, (match, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : match,
  );
}

/** Sorted, de-duplicated `{token}` names in a template. */
export function emailCopyPlaceholders(template: string): string[] {
  const found = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER)) {
    found.add(match[1] ?? "");
  }
  return [...found].sort();
}
