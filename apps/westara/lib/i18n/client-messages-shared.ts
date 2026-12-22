import type { AbstractIntlMessages } from "next-intl";

/**
 * Help articles are a few hundred KB. The root client provider must not
 * carry them. The Help page and the command palette load the locale JSON
 * when they are open (`loadHelpContentForLocale`).
 */
export function omitHelpContentFromClientMessages(
  messages: AbstractIntlMessages,
): AbstractIntlMessages {
  if (typeof messages !== "object" || messages == null) return messages;
  if (!("helpContent" in messages)) return messages;
  const { helpContent: _removed, ...rest } = messages;
  return rest;
}

/**
 * Namespaces the ROOT client provider carries. Everything that renders
 * under the root layout alone (login, register, sign-up, invite, plans,
 * legal request pages, offline, error pages, the Toaster) may only read
 * these. The whole product catalog is about 530 KB raw / 155 KB gzip in en
 * and ships on every response of a page that has a client provider, so
 * the signed-in and wizard trees add it back with
 * `FullClientMessagesProvider` (captain, ops, onboarding, setup layouts).
 * `client-messages-scope.test.ts` re-scans the reachable `useTranslations`
 * calls and fails when a route outside those layouts needs more.
 */
export const ROOT_CLIENT_MESSAGE_PATHS = [
  "auth",
  "common",
  "contractRequests",
  "kuendigen",
  "nav.legalFooter",
  "pages.recommend",
  "profile.language",
] as const;

function isRecord(value: unknown): value is AbstractIntlMessages {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Copy only the listed dotted paths (`"nav.legalFooter"`) into a new tree.
 * A path that is missing in the catalog is skipped, so a locale with a
 * gap does not throw (the i18n parity check owns the gaps).
 */
export function pickClientMessages(
  messages: AbstractIntlMessages,
  paths: readonly string[],
): AbstractIntlMessages {
  const out: Record<string, unknown> = {};
  for (const path of paths) {
    const keys = path.split(".");
    let source: unknown = messages;
    for (const key of keys) {
      source = isRecord(source) ? source[key] : undefined;
    }
    if (source === undefined) continue;
    let target = out;
    for (const key of keys.slice(0, -1)) {
      const next = target[key];
      if (isRecord(next)) {
        target = next as Record<string, unknown>;
      } else {
        const created: Record<string, unknown> = {};
        target[key] = created;
        target = created;
      }
    }
    const leaf = keys[keys.length - 1] as string;
    const existing = target[leaf];
    // A broader path listed later must not be shadowed by a narrower one.
    target[leaf] =
      isRecord(existing) && isRecord(source)
        ? { ...existing, ...source }
        : source;
  }
  return out as AbstractIntlMessages;
}

/** The catalog for the root client provider (see ROOT_CLIENT_MESSAGE_PATHS). */
export function rootClientMessages(
  messages: AbstractIntlMessages,
): AbstractIntlMessages {
  return pickClientMessages(
    omitHelpContentFromClientMessages(messages),
    ROOT_CLIENT_MESSAGE_PATHS,
  );
}
