/** Client-safe nav message lookup — mirrors messages/{locale}.json nav namespace. */

export type CaptainNavMessages = {
  groups: Record<string, string>;
  items: Record<string, string>;
};

export type CaptainNavTranslator = (
  scope: "groups" | "items",
  key: string,
) => string;

export function createCaptainNavTranslator(
  messages: CaptainNavMessages,
): CaptainNavTranslator {
  return (scope, key) => messages[scope][key] ?? key;
}

/** Build a translator from next-intl's `useTranslations('nav')` callback. */
export function captainNavTranslatorFromIntl(
  t: (key: string) => string,
): CaptainNavTranslator {
  return (scope, key) => t(`${scope}.${key}`);
}
