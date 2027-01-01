import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { FINAPI_LIVE_ACCESS_BASE } from "@/lib/captain/account-aggregation/finapi-env-shared";
import {
  FINAPI_CASH_TRANSACTION_VIEW,
  finapiTransactionIsAdjustingEntry,
} from "@/lib/captain/account-aggregation/finapi-map-json-shared";
import { finapiSandboxRealBankInterfaces } from "@/lib/captain/account-aggregation/finapi-map-shared";
import {
  finapiBackgroundUpdatePlan,
  finapiSilentRefreshHeaders,
} from "@/lib/captain/account-aggregation/finapi-map-webform-shared";
import { AIS_HOLEN_FRESH_WEBFORM_MS } from "@/lib/captain/bank-ais/bank-ais-holen-shared";

import { monorepoRoot, westaraAppRoot } from "./monorepo-root";

/**
 * FAQ SSOT is packages/marketing-shared/content/help-*.json.
 * messages/help-content-*.json is a legacy mirror — must stay byte-identical when present.
 * All marketing Help locales must expose the same FAQ item ids (no locale-only product features).
 */

type HelpPayload = {
  sections: Array<{
    id: string;
    title?: string;
    description?: string;
    items: Array<{
      id: string;
      question?: string;
      answer?: string;
      productMode?: string;
      links?: Array<{ label: string; href: string }>;
    }>;
  }>;
  resources?: Array<{
    label: string;
    href: string;
    description?: string;
    depth?: string;
  }>;
};

function loadHelp(
  root: string,
  locale:
    | "en"
    | "de"
    | "el"
    | "es"
    | "fr"
    | "it"
    | "pt"
    | "nl"
    | "da"
    | "pl"
    | "ru",
): HelpPayload {
  const raw = readFileSync(
    path.join(root, "packages/marketing-shared/content", `help-${locale}.json`),
    "utf8",
  );
  return JSON.parse(raw) as HelpPayload;
}

function itemIds(payload: HelpPayload): string[] {
  return payload.sections
    .flatMap((section) => section.items.map((item) => item.id))
    .sort();
}

describe("finAPI locks are enforced in code", () => {
  it("plans add, renew, and the confirmed second sign-in from the functions", () => {
    const add = finapiBackgroundUpdatePlan({ call: "add", scopes: ["cash"] });
    expect(add.importNewAccountsMode).toBe("CONDITIONAL");
    expect(add.importNewAccounts).toBe("omit");
    expect(add.allowedInterfaces).toBeNull();
    expect(add.manageSavedSettings).toBeNull();
    expect(add.accountTypes).toEqual(["CHECKING", "SAVINGS"]);

    const renew = finapiBackgroundUpdatePlan({ call: "renew" });
    expect(renew.importNewAccountsMode).toBe("SKIP");
    expect(renew.accountTypes).toBeNull();
    expect(renew.allowedInterfaces).toBeNull();
    expect(renew.importNewAccounts).toBe(false);

    const forced = finapiBackgroundUpdatePlan({
      call: "consent_refresh",
      scopes: ["card"],
    });
    expect(forced.importNewAccountsMode).toBe("FORCED");
    expect(forced.accountTypes).toEqual(["CREDIT_CARD"]);
    expect(forced.allowedInterfaces).toBeNull();

    expect(finapiSilentRefreshHeaders({})).toEqual({});
    expect(finapiSilentRefreshHeaders({ customerIp: "203.0.113.5" })).toEqual(
      {},
    );
    const headers = finapiSilentRefreshHeaders({
      customerIp: "203.0.113.5",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    });
    expect(headers["PSU-IP-Address"]).toBe("203.0.113.5");
    expect(headers["PSU-Device-OS"]).toBe("iOS");
    expect(headers["PSU-User-Agent"]).toBeTruthy();

    expect(AIS_HOLEN_FRESH_WEBFORM_MS).toBe(15 * 60_000);
    expect(finapiTransactionIsAdjustingEntry({ isAdjustingEntry: true })).toBe(
      true,
    );
    expect(finapiTransactionIsAdjustingEntry({ isAdjustingEntry: false })).toBe(
      false,
    );
    expect(FINAPI_CASH_TRANSACTION_VIEW).toBe("userView");
    expect(FINAPI_LIVE_ACCESS_BASE).toBe("https://live.finapi.io");
    expect(
      finapiSandboxRealBankInterfaces({
        isTestBank: false,
        interfaces: [{ bankingInterface: "FINTS_SERVER" }],
      }),
    ).toEqual(["FINTS_SERVER"]);
    expect(
      finapiSandboxRealBankInterfaces({
        isTestBank: true,
        interfaces: [{ bankingInterface: "FINTS_SERVER" }],
      }),
    ).toBeNull();
  });
});

describe("help content FAQ SSOT parity", () => {
  const root = monorepoRoot();
  const appRoot = westaraAppRoot();

  for (const locale of ["en", "de"] as const) {
    it(`messages/help-content-${locale}.json matches package content when present`, () => {
      const pkgPath = path.join(
        root,
        "packages/marketing-shared/content",
        `help-${locale}.json`,
      );
      const msgPath = path.join(
        appRoot,
        "messages",
        `help-content-${locale}.json`,
      );
      const pkg = readFileSync(pkgPath, "utf8");
      let msg: string;
      try {
        msg = readFileSync(msgPath, "utf8");
      } catch {
        // Mirror optional once removed — package file must still exist.
        expect(pkg.length).toBeGreaterThan(100);
        return;
      }
      expect(msg, `Update both files or run export-help-messages`).toBe(pkg);
    });
  }

  it("all Help locales expose the same FAQ item ids (no locale-only features)", () => {
    const enIds = itemIds(loadHelp(root, "en"));
    const deIds = itemIds(loadHelp(root, "de"));
    const elIds = itemIds(loadHelp(root, "el"));
    const esIds = itemIds(loadHelp(root, "es"));
    const frIds = itemIds(loadHelp(root, "fr"));
    const itIds = itemIds(loadHelp(root, "it"));
    const ptIds = itemIds(loadHelp(root, "pt"));
    const nlIds = itemIds(loadHelp(root, "nl"));
    const daIds = itemIds(loadHelp(root, "da"));
    const plIds = itemIds(loadHelp(root, "pl"));
    const ruIds = itemIds(loadHelp(root, "ru"));
    expect(
      enIds,
      `de-only: ${deIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(deIds);
    expect(
      enIds,
      `el-only: ${elIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(elIds);
    expect(
      enIds,
      `es-only: ${esIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(esIds);
    expect(
      enIds,
      `fr-only: ${frIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(frIds);
    expect(
      enIds,
      `it-only: ${itIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(itIds);
    expect(
      enIds,
      `pt-only: ${ptIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(ptIds);
    expect(
      enIds,
      `nl-only: ${nlIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(nlIds);
    expect(
      enIds,
      `da-only: ${daIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(daIds);
    expect(
      enIds,
      `pl-only: ${plIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(plIds);
    expect(
      enIds,
      `ru-only: ${ruIds.filter((id) => !enIds.includes(id)).join(", ")}`,
    ).toEqual(ruIds);
    expect(enIds).toContain("etoro-connect");
    expect(enIds).toContain("etoro-csv-vs-connect");
    expect(enIds).toContain("etoro-holen-skipped");
    for (const removed of [
      "ibkr-connect",
      "ibkr-csv-vs-connect",
      "ibkr-holen-skipped",
      "ibkr-flex-setup",
    ]) {
      expect(enIds).not.toContain(removed);
    }
    expect(enIds).toContain("household-statement-check");
    expect(enIds).toContain("household-open-banking");
    expect(enIds).toContain("security-open-banking");
    expect(enIds).toContain("ais-file-or-live");
    expect(enIds).toContain("ais-consent");
    const aisItems = loadHelp(root, "en")
      .sections.find((section) => section.id === "ais")
      ?.items.map((item) => item.id);
    expect(aisItems).toEqual([
      "security-open-banking",
      "household-open-banking",
      "ais-file-or-live",
      "ais-consent",
      "ais-destination",
      "ais-assign",
      "ais-skip",
      "ais-add-more",
      "ais-fetch",
      "ais-categories",
      "ais-disconnect",
      "ais-holders",
      "ais-troubleshoot",
    ]);
    expect(enIds).toContain("accounts-merge-iban");
    expect(enIds).toContain("pricing-plan-changes");
    expect(enIds).toContain("bitcoin-wallet-opening");
    expect(enIds).toContain("bitcoin-wallet-cost-baseline");
    expect(enIds).toContain("start-product-grammar");
    expect(enIds).toContain("start-help-own-chat");
    expect(enIds).toContain("start-how-different");
    expect(enIds).toContain("start-shortcuts");
    expect(enIds).toContain("start-install");
    expect(enIds).toContain("security-delete");
    expect(enIds).toContain("household-person-filter");
    expect(enIds).toContain("household-forecast-drift");
    expect(enIds).toContain("household-snapshot");
    expect(enIds).toContain("command-fleet-views");
    expect(enIds).toContain("ai-analyst-not-advisor");
    expect(enIds).toContain("ai-household-briefing");
    expect(enIds).toContain("ai-use");
    expect(enIds).toContain("ai-limits");
    expect(enIds).toContain("security-two-factor");
    expect(enIds).toContain("start-app-focus");
    expect(enIds).toContain("household-savings-goals");
    expect(enIds).toContain("actuals-split");
    expect(enIds).toContain("actuals-receipt-match");
    expect(enIds).toContain("household-contracts");
    expect(enIds).toContain("household-contracts-detection");
    expect(enIds).toContain("household-contracts-gate");
    expect(enIds).toContain("household-contracts-notice");
    expect(enIds).toContain("accounts-illiquid");
    expect(enIds).toContain("accounts-illiquid-totals");
    expect(enIds).toContain("accounts-illiquid-loan");
    expect(enIds).toContain("accounts-loan");
    expect(enIds).toContain("start-self-host");
    expect(enIds).toContain("start-self-host-outbound");
    expect(enIds).toContain("bitcoin-sovereignty-start9");

    const sectionItems = (sectionId: string) =>
      loadHelp(root, "en")
        .sections.find((section) => section.id === sectionId)
        ?.items.map((item) => item.id);
    expect(sectionItems("contracts")).toEqual([
      "household-contracts",
      "household-contracts-detection",
      "household-contracts-gate",
      "household-contracts-notice",
    ]);
    expect(sectionItems("illiquid")).toEqual([
      "accounts-illiquid",
      "accounts-precious-metals",
      "accounts-illiquid-totals",
      "accounts-illiquid-loan",
    ]);
    expect(sectionItems("selfhost")).toEqual([
      "start-self-host",
      "start-self-host-outbound",
      "bitcoin-sovereignty-start9",
    ]);
    expect(sectionItems("household")).toContain("actuals-split");
    expect(sectionItems("household")).toContain("actuals-receipt-match");
    expect(sectionItems("household")).not.toContain("household-contracts");
    expect(sectionItems("accounts")).not.toContain("accounts-illiquid");
    expect(sectionItems("start")).not.toContain("start-self-host");
    expect(sectionItems("bitcoin")).not.toContain("bitcoin-sovereignty-start9");
  });

  it("EN/DE Open Banking Help names AISP raw lines, private file path, not Westara-blind", () => {
    const en = loadHelp(root, "en");
    const de = loadHelp(root, "de");
    const byId = (payload: HelpPayload, id: string) => {
      for (const section of payload.sections) {
        const item = section.items.find((row) => row.id === id);
        if (item) return item.answer ?? "";
      }
      return "";
    };
    const enSafety = byId(en, "security-open-banking").toLowerCase();
    const enFile = byId(en, "ais-file-or-live").toLowerCase();
    const deSafety = byId(de, "security-open-banking").toLowerCase();
    const deFile = byId(de, "ais-file-or-live").toLowerCase();

    expect(enSafety).toMatch(/raw bank lines/);
    expect(enSafety).toMatch(/westara-blind/);
    expect(enSafety).toMatch(/private path/);
    expect(enSafety).not.toMatch(
      /we do not store (full )?ibans|never store a full iban/,
    );
    expect(enFile).toMatch(/private path/);
    expect(enFile).toMatch(/raw bookings|raw bank/);
    expect(enFile).toMatch(/westara-blind/);

    expect(deSafety).toMatch(/rohbuchungen/);
    expect(deSafety).toMatch(/westara-blind/);
    expect(deSafety).toMatch(/privater weg|keinen aisp/);
    expect(deSafety).not.toMatch(/wir speichern nie eine vollst/);
    expect(deFile).toMatch(/privater weg|keinen aisp|kein lizenzierter aisp/);
    expect(deFile).toMatch(/rohbuchungen/);
    expect(deFile).toMatch(/westara-blind/);
  });

  it("EN/DE AIS add-more Help: one form for several types, later Giro is a match, remove keeps bookings", () => {
    const en = loadHelp(root, "en");
    const de = loadHelp(root, "de");
    const byId = (payload: HelpPayload, id: string) => {
      for (const section of payload.sections) {
        const item = section.items.find((row) => row.id === id);
        if (item) return item.answer ?? "";
      }
      return "";
    };
    const enAdd = byId(en, "ais-add-more").toLowerCase();
    const deAdd = byId(de, "ais-add-more").toLowerCase();
    const enDisconnect = byId(en, "ais-disconnect").toLowerCase();
    const deDisconnect = byId(de, "ais-disconnect").toLowerCase();

    expect(enAdd).toMatch(/one bank form covers all of them/);
    expect(enAdd).toMatch(/later form may still list/);
    expect(enAdd).toMatch(/same account/);
    expect(enAdd).toMatch(/bookings stay/);
    expect(enAdd).toMatch(/new import/);
    expect(enAdd).toMatch(/one more sign-in/);
    expect(enAdd).toMatch(/accounts already linked stay/);
    expect(enAdd).toMatch(/does not mark the type not included/);
    expect(deAdd).toMatch(/ein bankformular deckt alle ab/);
    expect(deAdd).toMatch(/späteres formular/);
    expect(deAdd).toMatch(/dasselbe konto/);
    expect(deAdd).toMatch(/buchungen bleiben/);
    expect(deAdd).toMatch(/neuer import/);
    expect(deAdd).toMatch(/weitere anmeldung/);
    expect(deAdd).toMatch(/schon verknüpfte konten/);
    expect(deAdd).toMatch(/markiert die art nicht/);

    const enFetch = byId(en, "ais-fetch").toLowerCase();
    const deFetch = byId(de, "ais-fetch").toLowerCase();
    expect(enFetch).toMatch(/already downloaded/);
    expect(enFetch).toMatch(/90/);
    expect(enFetch).toMatch(/renew access/);
    expect(enFetch).toMatch(/fetch stays beside it/);
    expect(enFetch).toMatch(/up to 3 years/);
    expect(enFetch).toMatch(/this year/);
    expect(deFetch).toMatch(/schon geladen/);
    expect(deFetch).toMatch(/90/);
    expect(deFetch).toMatch(/zugang erneuern/);
    expect(deFetch).toMatch(/holen bleibt daneben/);
    expect(deFetch).toMatch(/3 jahre/);
    expect(deFetch).toMatch(/dieses jahr/);

    const enFile = byId(en, "ais-file-or-live").toLowerCase();
    const deFile = byId(de, "ais-file-or-live").toLowerCase();
    expect(enFile).toMatch(/test bank connection/);
    expect(enFile).toMatch(/not copied to the live host/);
    expect(enFile).toMatch(/pin channel/);
    expect(deFile).toMatch(/test-bankverbindung/);
    expect(deFile).toMatch(/nicht auf den live-host/);
    expect(deFile).toMatch(/pin-kanal/);

    const enHow = byId(en, "household-open-banking").toLowerCase();
    const deHow = byId(de, "household-open-banking").toLowerCase();
    expect(enHow).toMatch(/test bank connection/);
    expect(enHow).toMatch(/not the live bank/);
    expect(deHow).toMatch(/test-bankverbindung/);
    expect(deHow).toMatch(/nicht die live-bank/);

    expect(enDisconnect).toMatch(/new import/);
    expect(enDisconnect).toMatch(/renew access/);
    expect(enDisconnect).toMatch(/remove account types/);
    expect(enDisconnect).toMatch(/bookings stay/);
    expect(deDisconnect).toMatch(/neuer import/);
    expect(deDisconnect).toMatch(/zugang erneuern/);
    expect(deDisconnect).toMatch(/kontenarten entfernen/);
    expect(deDisconnect).toMatch(/buchungen bleiben/);

    const enConsent = byId(en, "ais-consent").toLowerCase();
    const deConsent = byId(de, "ais-consent").toLowerCase();
    expect(enConsent).not.toMatch(/optional wipe/);
    expect(deConsent).not.toMatch(/optionale leeren/);
    expect(enConsent).toMatch(/remove bank connection/);
    expect(enConsent).toMatch(/separate typed confirm/);
    expect(deConsent).toMatch(/bankverbindung entfernen/);
    expect(deConsent).toMatch(/getrennte bestätigung/);

    const enTrouble = byId(en, "ais-troubleshoot").toLowerCase();
    const deTrouble = byId(de, "ais-troubleshoot").toLowerCase();
    expect(enTrouble).toMatch(/card or depot did not connect/);
    expect(enTrouble).toMatch(/same login/);
    expect(enTrouble).toMatch(/several minutes/);
    expect(deTrouble).toMatch(/karte oder depot fehlt/);
    expect(deTrouble).toMatch(/demselben login/);
    expect(deTrouble).toMatch(/mehrere minuten/);
    expect(enTrouble).toMatch(/sign in once more on the same login/);
    expect(deTrouble).toMatch(/einmal mehr auf demselben login/);

    const enReg = byId(en, "accounts-registry").toLowerCase();
    const deReg = byId(de, "accounts-registry").toLowerCase();
    const staleOneForm = [
      "uno en uno",
      "un formulaire à la fois",
      "un modulo ciascuno",
      "jeden formularz naraz",
      "um formulário cada",
      "по одной форме",
      "Toque un tipo",
      "Touchez un type",
      "Dotknij pozostałego",
    ];
    for (const locale of [
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "da",
      "el",
      "ru",
    ] as const) {
      const add = byId(loadHelp(root, locale), "ais-add-more");
      const fetch = byId(loadHelp(root, locale), "ais-fetch").toLowerCase();
      for (const phrase of staleOneForm) {
        expect(add).not.toContain(phrase);
      }
      expect(fetch).toContain("90");
    }

    expect(enReg).toMatch(/move bookings onto another existing account/);
    expect(enReg).toMatch(/confirm stays off until you pick/);
    expect(enReg).toMatch(/remaining principal/);
    expect(enReg).toMatch(/membership/);
    expect(deReg).toMatch(/buchungen auf ein anderes vorhandenes konto/);
    expect(deReg).toMatch(/bestätigen bleibt aus/);
    expect(deReg).toMatch(/restschuld/);
    expect(deReg).toMatch(/mitgliedschaft/);
  });

  it("EN/DE self-host Help: packaging honesty, no air-gap AIS, no license heartbeat", () => {
    const en = loadHelp(root, "en");
    const de = loadHelp(root, "de");
    const byId = (payload: HelpPayload, id: string) => {
      for (const section of payload.sections) {
        const item = section.items.find((row) => row.id === id);
        if (item) return item.answer ?? "";
      }
      return "";
    };
    const enHost = byId(en, "start-self-host").toLowerCase();
    const enOut = byId(en, "start-self-host-outbound").toLowerCase();
    const enBtc = byId(en, "bitcoin-sovereignty-start9").toLowerCase();
    const deHost = byId(de, "start-self-host").toLowerCase();
    const deOut = byId(de, "start-self-host-outbound").toLowerCase();
    const deBtc = byId(de, "bitcoin-sovereignty-start9").toLowerCase();

    expect(enHost).toMatch(/the ready-to-run docker image is available/);
    // Honest availability: from-source technical setup, ready-to-run Docker image available.
    expect(enHost).toMatch(/self-host from source: technical setup today/);
    expect(enHost).not.toMatch(/bring your own keys for ai and live bank/);
    expect(enHost).not.toMatch(/docker from source/);
    expect(enHost).toMatch(/\*\*not\*\* air-gap/);
    expect(enHost).toMatch(/no license mail/);
    expect(enHost).not.toMatch(/sideload|start9/);
    expect(enOut).toMatch(/yahoo/);
    expect(enOut).toMatch(/bitcoin/);
    expect(enOut).not.toMatch(/coingecko/);
    expect(enOut).toMatch(/raw bank lines/);
    expect(enOut).toMatch(/no license check/);
    expect(enOut).toMatch(/no westara\.io heartbeat/);
    expect(enOut).toMatch(/no air-gapped open banking/);
    expect(enOut).toMatch(/stale/);
    expect(enOut).not.toMatch(/attach provider keys if you want marks/);
    expect(enBtc).toMatch(/\*\*not\*\* air-gap/);
    expect(enBtc).toMatch(/esplora/);

    expect(deHost).toMatch(/das einsatzbereite docker-image ist verfügbar/);
    expect(deHost).toMatch(
      /selbst hosten aus dem quellcode: heute eine technische einrichtung/,
    );
    expect(deHost).not.toMatch(/für ki und live-bank/);
    expect(deHost).not.toMatch(/docker aus dem quellcode/);
    expect(deHost).toMatch(/keine lizenz-mail/);
    expect(deHost).toMatch(/kein tarif/);
    expect(deOut).toMatch(/yahoo/);
    expect(deOut).toMatch(/bitcoin/);
    expect(deOut).not.toMatch(/coingecko/);
    expect(deOut).toMatch(/rohbuchungen/);
    expect(deOut).toMatch(/keine lizenzprüfung/);
    expect(deOut).toMatch(/keinen westara\.io-heartbeat/);
    expect(deOut).toMatch(/kein air-gapped open banking/);
    expect(deBtc).toMatch(/\*\*kein\*\* air-gap/);
    expect(deBtc).toMatch(/esplora/);
  });

  it("every Help locale: outbound names Yahoo plus a generic Bitcoin price source and does not sell keys-for-marks", () => {
    const locales = [
      "en",
      "de",
      "el",
      "es",
      "fr",
      "it",
      "pt",
      "nl",
      "da",
      "pl",
      "ru",
    ] as const;
    const byId = (payload: HelpPayload, id: string) => {
      for (const section of payload.sections) {
        const item = section.items.find((row) => row.id === id);
        if (item) return item.answer ?? "";
      }
      return "";
    };
    for (const locale of locales) {
      const out = byId(loadHelp(root, locale), "start-self-host-outbound");
      expect(out, locale).toMatch(/Yahoo/);
      expect(out, locale).toMatch(/Bitcoin/);
      expect(out.toLowerCase(), locale).not.toMatch(/coingecko/);
      expect(out.toLowerCase(), locale).not.toMatch(
        /attach provider keys if you want marks|anbiedersleutels als u koersen|clés de fournisseur si vous voulez|chiavi di fornitori se vuole|claves de proveedor si quiere|chaves de fornecedor se quiser|udbydernøgler, hvis du vil have kurser|klucze dostawców, jeśli chce|κλειδιά παρόχου αν θέλετε|ключи поставщиков, если нужны/,
      );
    }
  });

  it("every Help locale: self-host states own keys vs Westara Cloud-only and omits internal env/slug names", () => {
    const locales = [
      "en",
      "de",
      "el",
      "es",
      "fr",
      "it",
      "pt",
      "nl",
      "da",
      "pl",
      "ru",
    ] as const;
    const byId = (payload: HelpPayload, id: string) => {
      for (const section of payload.sections) {
        const item = section.items.find((row) => row.id === id);
        if (item) return item.answer ?? "";
      }
      return "";
    };
    for (const locale of locales) {
      const payload = loadHelp(root, locale);
      const host = byId(payload, "start-self-host");
      const resource = payload.resources?.find(
        (row) => row.href === "/help?item=start-self-host",
      );
      expect(resource?.description, locale).toBeTruthy();

      for (const [field, text] of [
        ["start-self-host", host],
        ["resource", resource?.description ?? ""],
      ] as const) {
        expect(text, `${locale} ${field}`).toMatch(/Open Banking/);
        expect(text, `${locale} ${field}`).toMatch(/Google/);
        expect(text, `${locale} ${field}`).toMatch(/Apple/);
        expect(text, `${locale} ${field}`).toMatch(/Westara Cloud/);
      }

      expect(host.toLowerCase(), locale).toMatch(
        /broker|mægler|μεσίτη|bróker|courtier|corretor|брокер/,
      );
      expect(host.toLowerCase(), locale).toMatch(
        /own keys|eigene schlüssel|egne nøgler|δικά σας κλειδιά|propias claves|propres clés|sue chiavi|eigen sleutels|własnych kluczy|próprias chaves|собственные ключи/,
      );

      expect(host.toLowerCase(), locale).not.toMatch(
        /keys for ai and live bank|für ki und live-bank|nøgler til ai og live bank|ζωντανή σύνδεση τράπεζας|el banco en directo|la banque en direct|la banca in diretta|live bankkoppeling|żywego połączenia z bankiem|o banco em direto|живого подключения банка/,
      );

      const userFacingTexts: string[] = [
        ...(payload.resources ?? []).flatMap((r) => [
          r.label,
          r.description ?? "",
        ]),
        ...payload.sections.flatMap((s) => [
          s.title ?? "",
          s.description ?? "",
          ...s.items.flatMap((item) => [
            item.question ?? "",
            item.answer ?? "",
            ...(item.links ?? []).map((link) => link.label),
          ]),
        ]),
      ];
      for (const text of userFacingTexts) {
        expect(text, locale).not.toMatch(
          /NEXTAUTH_URL|AUTH_URL|start-self-host-outbound/,
        );
      }
    }
  });

  it("does not market internal CFO pack as a captain-facing product name", () => {
    const locales = [
      "en",
      "de",
      "el",
      "es",
      "fr",
      "it",
      "pt",
      "nl",
      "da",
      "pl",
      "ru",
    ] as const;
    const leak =
      /cfo[-\s]?pack|cfo[-\s]?paket|cfo[-\s]?pakket|cfo[-\s]?pakke|pack daf|paquete cfo|pacchetto cfo|pacote cfo|pakiet cfo|пакет cfo|πακέτο οικονομικού διευθυντή/i;
    for (const locale of locales) {
      const payload = loadHelp(root, locale);
      for (const section of payload.sections) {
        for (const item of section.items) {
          expect(
            item.question ?? "",
            `${locale} ${item.id} question`,
          ).not.toMatch(leak);
          expect(item.answer ?? "", `${locale} ${item.id} answer`).not.toMatch(
            leak,
          );
          for (const link of item.links ?? []) {
            expect(
              link.label,
              `${locale} ${item.id} → ${link.href}`,
            ).not.toMatch(leak);
          }
        }
      }
    }
  });

  it("locks money lent, recommend, VAT, cancel, rules, and open-month cashflow", () => {
    const byId = (locale: "en" | "de" | "es", id: string) => {
      const payload = loadHelp(root, locale);
      for (const section of payload.sections) {
        const item = section.items.find((row) => row.id === id);
        if (item) return item;
      }
      throw new Error(`${locale} missing ${id}`);
    };

    const enLent = byId("en", "accounts-receivable");
    expect(enLent.answer).toContain("Count in net worth");
    expect(enLent.answer).toContain("does not add a line on Income & expenses");
    expect(enLent.answer).toContain(
      "We do not broker or grant loans, and we do not collect anything.",
    );
    const deLent = byId("de", "accounts-receivable");
    expect(deLent.answer).toContain("Im Vermögen zählen");
    expect(deLent.answer).toContain(
      "Sie legt nicht von selbst eine Zeile in Einnahmen & Ausgaben an.",
    );
    const esLent = byId("es", "accounts-receivable");
    expect(esLent.answer).toContain("Contar en el patrimonio");
    expect(esLent.answer).not.toContain("cifra dorada **Patrimonio**");

    expect(byId("en", "pricing-plans").answer).toContain(
      "All prices are final. As a small business under Section 19 UStG, we don't charge VAT.",
    );
    expect(byId("en", "pricing-plans").answer).not.toContain("inkl. MwSt.");
    expect(byId("de", "pricing-plans").answer).toContain(
      "Alle Preise sind Endpreise. Als Kleinunternehmer (§ 19 UStG) berechnen wir keine Umsatzsteuer.",
    );
    expect(byId("de", "pricing-plans").answer).not.toContain("inkl. MwSt.");

    expect(byId("en", "pricing-plan-changes").answer).toContain(
      "Cancel contracts here",
    );
    expect(byId("en", "pricing-plan-changes").answer).toContain(
      "one month’s notice",
    );
    expect(byId("de", "pricing-plan-changes").answer).toContain(
      "Verträge hier kündigen",
    );
    expect(byId("de", "pricing-plan-changes").answer).toContain("einem Monat");

    expect(byId("en", "household-autopilot-rules").answer).toContain(
      "Transfers between your accounts",
    );
    expect(byId("en", "household-autopilot-rules").answer).toContain(
      "Cash withdrawal",
    );
    expect(byId("de", "household-autopilot-rules").answer).toContain(
      "Umbuchungen zwischen deinen Konten",
    );
    expect(byId("de", "household-autopilot-rules").answer).toContain(
      "Bargeldautomat",
    );

    expect(byId("en", "command-bridge").answer).toContain("through today");
    expect(byId("de", "command-bridge").answer).toContain("bis heute");

    const enRecommend = byId("en", "start-recommend");
    expect(enRecommend.productMode).toBe("saas");
    expect(enRecommend.answer).toContain("You only see the count");
    expect(enRecommend.answer).toContain("does not change your plan");
    expect(byId("de", "start-recommend").answer).toContain(
      "ändert deinen Tarif",
    );
    expect(byId("de", "start-recommend").productMode).toBe("saas");
  });
});
