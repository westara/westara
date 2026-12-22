import type { HelpContentPayload } from "@/lib/captain/core/help-faq-loader";
import { type CaptainLocale, isCaptainLocale } from "@/lib/i18n/config";

/**
 * JSON modules infer `audience` as `string`. The product type narrows it.
 * Same cast the server catalog uses when it mounts `helpContent` on messages.
 */
const LOADERS = {
  en: () => import("@captain/marketing-shared/content/help-en.json"),
  de: () => import("@captain/marketing-shared/content/help-de.json"),
  es: () => import("@captain/marketing-shared/content/help-es.json"),
  fr: () => import("@captain/marketing-shared/content/help-fr.json"),
  it: () => import("@captain/marketing-shared/content/help-it.json"),
  pt: () => import("@captain/marketing-shared/content/help-pt.json"),
  nl: () => import("@captain/marketing-shared/content/help-nl.json"),
  da: () => import("@captain/marketing-shared/content/help-da.json"),
  pl: () => import("@captain/marketing-shared/content/help-pl.json"),
  el: () => import("@captain/marketing-shared/content/help-el.json"),
  ru: () => import("@captain/marketing-shared/content/help-ru.json"),
} as const satisfies Record<CaptainLocale, () => Promise<unknown>>;

const pending = new Map<CaptainLocale, Promise<HelpContentPayload>>();

function readHelpPayload(mod: unknown): HelpContentPayload {
  if (
    mod &&
    typeof mod === "object" &&
    "default" in mod &&
    mod.default &&
    typeof mod.default === "object" &&
    "sections" in mod.default
  ) {
    return mod.default as HelpContentPayload;
  }
  return mod as HelpContentPayload;
}

/** Locale help catalog. One in-flight import per locale; failures can retry. */
export function loadHelpContentForLocale(
  locale: string,
): Promise<HelpContentPayload> {
  const key: CaptainLocale = isCaptainLocale(locale) ? locale : "en";
  const cached = pending.get(key);
  if (cached) return cached;
  const request = LOADERS[key]()
    .then(readHelpPayload)
    .catch((error: unknown) => {
      pending.delete(key);
      throw error;
    });
  pending.set(key, request);
  return request;
}
