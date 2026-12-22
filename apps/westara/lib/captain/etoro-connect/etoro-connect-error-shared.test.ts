import { describe, expect, it } from "vitest";
import {
  buildEtoroConnectCopy,
  etoroConnectCashSkipToast,
  etoroConnectSkippedLine,
  mapEtoroConnectClientError,
  mapEtoroConnectLastError,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-shared";
import {
  classifyEtoroConnectError,
  mapEtoroConnectError,
} from "@/lib/captain/etoro-connect/etoro-connect-error-shared";
import {
  ETORO_CONNECT_HELP_HREF,
  ETORO_CONNECT_HELP_ITEM,
  ETORO_CONNECT_PARTIAL_CODE,
  ETORO_CONNECT_PARTIAL_LEGACY,
  ETORO_KEYS_EXTERNAL_HREF,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";

const en = buildEtoroConnectCopy("en");
const de = buildEtoroConnectCopy("de");

describe("buildEtoroConnectCopy guide", () => {
  it("has four key steps and a Help verb", () => {
    expect(en.guideSteps).toHaveLength(4);
    expect(de.guideSteps).toHaveLength(4);
    expect(en.helpLink.length).toBeGreaterThan(4);
    expect(de.helpLink.length).toBeGreaterThan(4);
    expect(en.ipNotNeeded.toLowerCase()).toMatch(/ip/);
    expect(de.ipNotNeeded.toLowerCase()).toMatch(/ip/);
    expect(ETORO_CONNECT_HELP_HREF).toBe(
      `/help?item=${ETORO_CONNECT_HELP_ITEM}`,
    );
    expect(ETORO_KEYS_EXTERNAL_HREF).toMatch(/^https:\/\/www\.etoro\.com\//);
  });

  it("uses eToro product key names, not header names", () => {
    expect(en.publicKey).toBe("Public key");
    expect(en.privateKey).toBe("Private key");
    expect(de.publicKey).toBe("Öffentlicher Schlüssel");
    expect(de.privateKey).toBe("Privater Schlüssel");
    expect(en.privateKeyHint.toLowerCase()).toMatch(/once/);
    expect(de.privateKeyHint.toLowerCase()).toMatch(/einmal/);
    expect(en.publicKeyHelper).toMatch(/API Key Management/);
    expect(de.publicKeyHelper).toMatch(/API-Schlüsselverwaltung/);
    expect(en.stepsTitle).toBe("Create New Key");
    expect(de.stepsTitle).toBe("API-Schlüssel erstellen");
    expect(de.keysExternal).toMatch(/API-Schlüsselverwaltung/);
    expect(en.openGap).toBe("Open positions differ from Activity");
    expect(de.openGap).toBe("Offene Positionen weichen vom Verlauf ab");
    expect(en.syncNowCash).toBe("Fetch cash");
    expect(de.syncNowCash).toBe("Giro holen");
    expect(en.cashShellHint).toBe("Snapshot from eToro");
    expect(de.cashShellHint).toBe("Stand von eToro");
    expect(en.copyShellHint).toMatch(/CopyTrader/i);
    expect(de.copyShellHint).toMatch(/CopyTrader/i);
    expect(en.toastCashScopeSkipped).toMatch(/eToro cash/i);
    expect(de.toastCashScopeSkipped).toMatch(/eToro-Guthaben/i);
    expect(etoroConnectCashSkipToast("scope", en)).toBe(
      en.toastCashScopeSkipped,
    );
    expect(etoroConnectCashSkipToast("empty", en)).toBeNull();
    expect(etoroConnectCashSkipToast("error", en)).toBe(en.toastCashFailed);
    expect(etoroConnectCashSkipToast("unsupported", en)).toBe(
      en.toastCashUnsupported,
    );
    expect(etoroConnectSkippedLine({ copy: 27, leverage: 1, cfd: 2 }, de)).toBe(
      "Nicht übernommen: CopyTrader 27 · Hebel 1 · Shorts 2",
    );
    expect(etoroConnectSkippedLine({ copy: 27, leverage: 1, cfd: 2 }, en)).toBe(
      "Not imported: CopyTrader 27 · Leverage 1 · Shorts 2",
    );
    expect(
      etoroConnectSkippedLine({ copy: 0, leverage: 0, cfd: 0 }, en),
    ).toBeNull();
    expect(etoroConnectSkippedLine({ copy: 3, leverage: 0, cfd: 0 }, en)).toBe(
      "Not imported: CopyTrader 3",
    );
    expect(`${en.openGap} ${de.openGap}`).not.toMatch(/CSV/i);
    expect(en.guideSteps.join(" ")).toMatch(/API Key Management/);
    expect(de.guideSteps.join(" ")).toMatch(/API-Schlüsselverwaltung/);
    expect(`${en.stepKeys} ${en.guideSteps.join(" ")}`).not.toMatch(
      /x-api-key|x-user-key|User key/i,
    );
    expect(`${de.stepKeys} ${de.guideSteps.join(" ")}`).not.toMatch(
      /x-api-key|x-user-key|User-Schlüssel/i,
    );
  });
});

describe("mapEtoroConnectError", () => {
  it("maps Write keys and migrations", () => {
    expect(mapEtoroConnectError("WRITE_KEY_REJECTED").status).toBe(400);
    expect(mapEtoroConnectError("WRITE_KEY_REJECTED").code).toBe(
      "WRITE_KEY_REJECTED",
    );
    expect(
      mapEtoroConnectError("relation etoro_connect_connections does not exist")
        .code,
    ).toBe("MIGRATION_REQUIRED");
    expect(
      mapEtoroConnectError(
        "relation etoro_connect_cash_accounts does not exist",
      ).code,
    ).toBe("MIGRATION_REQUIRED");
    expect(mapEtoroConnectError("ETORO_HTTP_502").status).toBe(502);
    expect(mapEtoroConnectError("ETORO_HTTP_502").code).toBe("ETORO_HTTP_502");
  });

  it("maps household and encryption", () => {
    expect(mapEtoroConnectError("VIEWER_READ_ONLY").status).toBe(403);
    expect(mapEtoroConnectError("CONNECT_DISABLED").status).toBe(403);
    expect(mapEtoroConnectError("ENCRYPTION_REQUIRED").status).toBe(503);
    expect(mapEtoroConnectError("RATE_LIMITED").status).toBe(429);
    expect(mapEtoroConnectError("SYNC_IN_PROGRESS").status).toBe(409);
  });

  it("classifies PARTIAL as a soft sync result, not HTTP 200", () => {
    const partial = classifyEtoroConnectError(ETORO_CONNECT_PARTIAL_CODE);
    expect(partial.code).toBe("PARTIAL");
    expect(partial.severity).toBe("soft");
    expect(partial.opsBucket).toBe("partial_sync");
    expect(partial.uiKey).toBe("lastErrorPartial");
    expect(mapEtoroConnectError(ETORO_CONNECT_PARTIAL_CODE).status).not.toBe(
      200,
    );
    expect(classifyEtoroConnectError(ETORO_CONNECT_PARTIAL_LEGACY).code).toBe(
      "PARTIAL",
    );
  });
});

describe("mapEtoroConnectLastError", () => {
  it("returns null for empty", () => {
    expect(mapEtoroConnectLastError(null, en)).toBeNull();
    expect(mapEtoroConnectLastError("  ", en)).toBeNull();
  });

  it("never shows machine codes", () => {
    expect(mapEtoroConnectLastError(ETORO_CONNECT_PARTIAL_CODE, en)).toEqual({
      text: en.lastErrorPartial,
      severity: "soft",
    });
    expect(mapEtoroConnectLastError(ETORO_CONNECT_PARTIAL_LEGACY, de)).toEqual({
      text: de.lastErrorPartial,
      severity: "soft",
    });
    expect(mapEtoroConnectLastError("ETORO_HTTP_429", de)?.severity).toBe(
      "soft",
    );
    expect(mapEtoroConnectLastError("ETORO_HTTP_429", de)?.text).toBe(
      de.errorRateLimited,
    );
    expect(mapEtoroConnectLastError("WRITE_KEY_REJECTED", en)?.text).toBe(
      en.errorWriteKey,
    );
    expect(mapEtoroConnectLastError("SOME_NEW_CODE", en)?.text).toBe(
      en.lastErrorGeneric,
    );
    expect(mapEtoroConnectLastError("SOME_NEW_CODE", en)?.text).not.toBe(
      "SOME_NEW_CODE",
    );
    expect(mapEtoroConnectLastError("CONNECT_FAILED", en)?.text).toBe(
      en.toastConnectFailed,
    );
    expect(mapEtoroConnectLastError("INTERNAL", en)?.text).toBe(en.errorVendor);
    expect(mapEtoroConnectLastError("SYNC_IN_PROGRESS", en)).toEqual({
      text: en.lastErrorBusy,
      severity: "soft",
    });
  });

  it("localizes hard errors in DE", () => {
    expect(mapEtoroConnectLastError("WRITE_KEY_REJECTED", de)?.text).toBe(
      de.errorWriteKey,
    );
    expect(de.errorWriteKey).toMatch(/Lesen|handeln/);
  });
});

describe("mapEtoroConnectClientError", () => {
  it("prefers code over raw body", () => {
    expect(
      mapEtoroConnectClientError(
        "WRITE_KEY_REJECTED",
        400,
        en,
        "WRITE_KEY_REJECTED",
      ),
    ).toBe(en.errorWriteKey);
    expect(
      mapEtoroConnectClientError(
        "eToro connect is off on this instance. Use CSV import.",
        403,
        en,
        "CONNECT_DISABLED",
      ),
    ).toBe(en.lastErrorDisabled);
    expect(
      mapEtoroConnectClientError(
        "ENCRYPTION_REQUIRED",
        503,
        en,
        "ENCRYPTION_REQUIRED",
      ),
    ).toBe(en.errorEncryption);
    expect(
      mapEtoroConnectClientError(
        "VIEWER_READ_ONLY",
        403,
        en,
        "VIEWER_READ_ONLY",
      ),
    ).toBe(en.errorForbidden);
  });

  it("does not toast SCREAMING_SNAKE", () => {
    expect(mapEtoroConnectClientError("ETORO_HTTP_502", 502, en)).toBe(
      en.errorVendor,
    );
    expect(mapEtoroConnectClientError("ETORO_HTTP_502", 502, en)).not.toBe(
      "ETORO_HTTP_502",
    );
  });
});
