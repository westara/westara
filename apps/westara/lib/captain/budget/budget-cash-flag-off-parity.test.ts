import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";

/**
 * Flag off = main (7de90601f; cash files and copy unchanged up to 47322a4ec), asserted by equality, not by "renders".
 * components/captain/cash/legacy/* are main's files byte for byte (only the
 * sibling import paths point into legacy/), and messages.cashLegacy is
 * main's `cash` namespace in every locale. Hashes are main's, fixed here.
 * Approved flag-off differences: ab3929f39 (partly split never auto-booked,
 * covered by its own S2-d tests) and c891002cb on cash-page-client only
 * (wallet history sends unbounded so one account and no year is accepted).
 */
const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

const MAIN_FILE_SHA: Record<string, string> = {
  "cash-page-client":
    "089f91caea2616c21d21bc6088ecf8046262df8359243c3b2722df8ae03d9d36",
  "cash-history":
    "cada8f615e761803c7f66cd70a92cc859bea51b7cbc3faa19b71438d28411b0f",
  "cash-expense-sheet":
    "d7e2d6876a11f6f1a8142fda3d54cd561f9193ef12584ca7e856beebb80cadfb",
  "cash-auto-category-section":
    "e153448e7480b02190a32bb7c33d1fb4c8b7ab31186873a5a2dca2e027b0064e",
  "cash-wallet-face":
    "5e2467767236acfbfcee53c111acac5235fe8314b46fbfda84567eafb8f19a77",
};

const MAIN_CASH_COPY_SHA: Record<string, string> = {
  da: "41e7f8ddd5de30750462afe5af9db8cfcc0b07d99ef9ab2b0e6afc45256454db",
  de: "0252661308550c1dcae9ec0d81d87a985190d28225c9b99420e9ac24102b2ad9",
  el: "9c8ea1174ae538469286c73498448c93f039a8bf94b845a8606ce360bd5191df",
  en: "e73c308009a1d3c5167d2ac2c0674a98608825eaf45ee4e253ad6bac25c58917",
  es: "b9d225d37e9b761614726563ef0bec5fcaa891cb2e07990e2acd2b0932058d4a",
  fr: "214564b4427ef398bfaef85d2e69eb4da55ee208cb28412342c835dcd7708d6d",
  it: "eaca3b4c3a1a14741275bf860afcd20440ffebb5f7c99ecc39da7b4ad5b0e24f",
  nl: "78186108481bcfa7c34f41829ef6b4bc30309c6ddef449170a432dd55fdd9cc7",
  pl: "a5800eb80816e1908ccabb9a96ff5152df1f230c37823676440f553ad40288a8",
  pt: "8a4a6ce28f99fa5cb27846f954a711e15f39f955afff4e670c77428450dd98d8",
  ru: "08a6c98c0bdbeb5b92dcac917d7218d2b70d53e4ea71d7308e40bf479b67ab52",
};

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [
          key,
          canonical((value as Record<string, unknown>)[key]),
        ]),
    );
  }
  return value;
}

describe("flag off = main (equality)", () => {
  it.each(Object.keys(MAIN_FILE_SHA))(
    "legacy/%s.tsx equals main's file",
    (name) => {
      const legacy = read(`components/captain/cash/legacy/${name}.tsx`).replace(
        /@\/components\/captain\/cash\/legacy\//g,
        "@/components/captain/cash/",
      );
      expect(sha(legacy)).toBe(MAIN_FILE_SHA[name]);
    },
  );

  it.each(Object.keys(MAIN_CASH_COPY_SHA))(
    "%s: messages.cashLegacy equals main's cash namespace",
    (loc) => {
      const json = JSON.parse(read(`messages/${loc}.json`));
      expect(sha(JSON.stringify(canonical(json.cashLegacy)))).toBe(
        MAIN_CASH_COPY_SHA[loc],
      );
    },
  );

  it("main's add-cash survives in the flag-off copy and sheet", () => {
    const de = JSON.parse(read("messages/de.json"));
    expect(de.cashLegacy.page.addCash).toBe("Bargeld hinzufügen");
    expect(
      read("components/captain/cash/legacy/cash-expense-sheet.tsx"),
    ).toMatch(/flow:\s*"expense"\s*\|\s*"income"/);
  });

  it("/cash and the Übersicht card route flag off through main's code and copy", () => {
    const page = read("app/(captain)/cash/page.tsx");
    expect(page).toContain(
      'import { CashPageClient as CashPageLegacyClient } from "@/components/captain/cash/legacy/cash-page-client";',
    );
    expect(page).toMatch(/<CashLegacyCopy>\s*<CashPageLegacyClient/);
    expect(page).toContain(
      'getTranslations(comingEnabled ? "cash" : "cashLegacy")',
    );
    const card = read("components/captain/bridge/bridge-cash-card.tsx");
    expect(card).toMatch(
      /if \(!props\.comingEnabled\) \{\s*return \(\s*<CashLegacyCopy>/,
    );
    const bridge = readBridgePageSources();
    expect(bridge).toMatch(/\? "cash"\s*: "cashLegacy"/);
  });
});
