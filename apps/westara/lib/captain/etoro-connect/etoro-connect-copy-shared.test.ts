import { describe, expect, it } from "vitest";
import {
  buildEtoroConnectCopy,
  buildEtoroConnectSyncedModel,
  formatEtoroConnectSyncedToast,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-shared";

describe("formatEtoroConnectSyncedToast", () => {
  it("does not call a Giro snapshot a Buchung", () => {
    expect(
      formatEtoroConnectSyncedToast("de", { imported: 1, cashAccounts: 1 }),
    ).toBe("eToro-Saldo übernommen");
  });

  it("names a single new Activity row", () => {
    expect(
      formatEtoroConnectSyncedToast("de", {
        imported: 1,
        cashAccounts: 0,
        sample: { symbol: "AAPL", type: "buy" },
      }),
    ).toBe("1 Depotumsatz übernommen · AAPL Kauf");
  });

  it("splits trades from cash when both landed", () => {
    expect(
      formatEtoroConnectSyncedToast("de", {
        imported: 3,
        cashAccounts: 1,
        sample: { symbol: "AAPL", type: "buy" },
      }),
    ).toBe("2 Depotumsätze übernommen · eToro-Saldo übernommen");
  });

  it("says eToro is current when nothing new landed", () => {
    expect(formatEtoroConnectSyncedToast("de", { imported: 0 })).toBe(
      "eToro aktuell",
    );
  });
});

describe("buildEtoroConnectSyncedModel", () => {
  it("keeps the symbol off the hero and warns when the history is partial", () => {
    const model = buildEtoroConnectSyncedModel(
      "de",
      {
        imported: 2,
        cashAccounts: 1,
        sample: { symbol: "AAPL", type: "buy" },
      },
      true,
    );
    expect(model.tone).toBe("warning");
    expect(model.hero).toEqual({
      figure: "1",
      label: "Depotumsatz übernommen",
    });
    expect(model.support).toBe("AAPL Kauf");
    expect(model.facts).toEqual([{ label: "eToro-Saldo", value: "1" }]);
    expect(model.notes?.[0]).not.toContain("·");
    expect(JSON.stringify(model)).not.toContain("·");
  });
});

describe("buildEtoroConnectCopy toastSynced", () => {
  it("uses the named formatter", () => {
    const copy = buildEtoroConnectCopy("de");
    expect(
      copy.toastSynced({
        imported: 1,
        cashAccounts: 1,
      }),
    ).toBe("eToro-Saldo übernommen");
  });
});
