/** ICU-style `{var}` template interpolation — shared across namespaces. */

export type MessageFormatPart =
  | { type: "text"; value: string }
  | { type: "var"; key: string };

/** Split `{var}` placeholders so UI can render links or other nodes. */
export function formatMessageParts(template: string): MessageFormatPart[] {
  const parts: MessageFormatPart[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  let match = re.exec(template);
  while (match) {
    if (match.index > last) {
      parts.push({ type: "text", value: template.slice(last, match.index) });
    }
    parts.push({ type: "var", key: match[1] ?? "" });
    last = match.index + match[0].length;
    match = re.exec(template);
  }
  if (last < template.length) {
    parts.push({ type: "text", value: template.slice(last) });
  }
  return parts;
}

export function formatMessage(
  template: string,
  vars: Record<string, string | number>,
): string {
  return formatMessageParts(template)
    .map((part) =>
      part.type === "text"
        ? part.value
        : String(vars[part.key] ?? `{${part.key}}`),
    )
    .join("");
}

/**
 * Interpolate a next-intl message template.
 * Use `t.raw(key)` — never `t(key)` when the string contains `{placeholders}`.
 */
export function formatIntlMessage(
  t: { raw: (key: string) => string },
  key: string,
  vars: Record<string, string | number>,
): string {
  return formatMessage(t.raw(key), vars);
}
