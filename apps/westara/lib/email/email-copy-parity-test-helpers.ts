/**
 * Test helpers for per-locale email copy packs (not shipped to the app).
 */

import { expect } from "vitest";

import { emailCopyPlaceholders } from "@/lib/email/email-copy-fill-shared";
import { APP_REQUEST_LOCALES } from "@/lib/i18n/app-request-locale-shared";

/** Informal-address markers that must not appear in ES / IT (usted / Lei). */
const INFORMAL_ES_IT =
  /(?:^|[^\p{L}])(tú|tu|tus|ti|te|tuo|tua|tuoi|tue|tuyo|tuya|contigo)(?![\p{L}])/iu;

export function flattenCopy(
  value: unknown,
  path = "",
): Array<[string, string]> {
  if (typeof value === "string") return [[path, value]];
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(
      ([key, child]) => flattenCopy(child, path ? `${path}.${key}` : key),
    );
  }
  return [];
}

/** Every locale: same keys as EN, non-empty text, same `{placeholders}`. */
export function expectCopyParity(
  pack: Readonly<Record<string, unknown>>,
): void {
  for (const locale of APP_REQUEST_LOCALES) {
    expect(pack[locale], `missing locale ${locale}`).toBeDefined();
  }
  const en = new Map(flattenCopy(pack.en));
  expect(en.size).toBeGreaterThan(0);
  for (const locale of APP_REQUEST_LOCALES) {
    const mine = new Map(flattenCopy(pack[locale]));
    expect([...mine.keys()].sort(), `keys for ${locale}`).toEqual(
      [...en.keys()].sort(),
    );
    for (const [key, text] of mine) {
      expect(text.trim().length, `${locale}.${key} is empty`).toBeGreaterThan(
        0,
      );
      expect(
        emailCopyPlaceholders(text),
        `${locale}.${key} placeholders`,
      ).toEqual(emailCopyPlaceholders(en.get(key) ?? ""));
    }
  }
}

/** ES and IT use the formal address. Simple marker heuristic. */
export function expectFormalEsIt(
  pack: Readonly<Record<string, unknown>>,
): void {
  for (const locale of ["es", "it"] as const) {
    for (const [key, text] of flattenCopy(pack[locale])) {
      expect(
        INFORMAL_ES_IT.test(text),
        `${locale}.${key} looks informal: ${text}`,
      ).toBe(false);
    }
  }
}
