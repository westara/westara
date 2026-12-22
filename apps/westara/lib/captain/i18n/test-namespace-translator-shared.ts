import { formatMessage } from "@/lib/i18n/message-format";

function getNestedMessage(
  messages: Record<string, unknown>,
  key: string,
): string | undefined {
  const parts = key.split(".");
  let current: unknown = messages;
  for (const part of parts) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

function formatIcuPlural(
  template: string,
  values: Record<string, string | number>,
): string {
  const withPlurals = template.replace(
    /\{(\w+), plural, one \{([^}]*)\} other \{([^}]*)\}\}/g,
    (_, varName: string, one: string, other: string) => {
      const count = Number(values[varName] ?? 0);
      const branch = count === 1 ? one : other;
      return branch.replaceAll("#", String(count));
    },
  );
  return formatMessage(withPlurals, values);
}

export function createTestNamespaceTranslator(
  messages: Record<string, unknown>,
): (key: string, values?: Record<string, string | number>) => string {
  return (key, values) => {
    const template = getNestedMessage(messages, key);
    if (!template) return key;
    if (!values) return template;
    return formatIcuPlural(template, values);
  };
}
