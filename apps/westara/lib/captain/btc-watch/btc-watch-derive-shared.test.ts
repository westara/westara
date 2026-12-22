import { describe, expect, it } from "vitest";

import {
  collectGapScanIndices,
  deriveBtcAddressAt,
  indexWithinGapWindow,
  planGapScan,
  previewReceiveAddresses,
} from "@/lib/captain/btc-watch/btc-watch-derive-shared";
import { bip32FingerprintFromXpub } from "@/lib/captain/btc-watch/btc-watch-fingerprint-shared";
import { satsToBtcQuantity } from "@/lib/captain/btc-watch/btc-watch-shared";
import { parseBtcExtendedPublicKey } from "@/lib/captain/btc-watch/btc-watch-slip132-shared";

/** BIP-0084 account 0 zpub. */
const BIP84_ZPUB =
  "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";

describe("Bitcoin address derivation (BIP84)", () => {
  const parsed = parseBtcExtendedPublicKey(BIP84_ZPUB);
  if (!parsed.ok) throw new Error("fixture zpub failed");

  it("matches BIP-0084 receive addresses", () => {
    expect(
      deriveBtcAddressAt(parsed.normalizedXpub, "p2wpkh", 0, 0).address,
    ).toBe("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
    expect(
      deriveBtcAddressAt(parsed.normalizedXpub, "p2wpkh", 0, 1).address,
    ).toBe("bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g");
  });

  it("matches BIP-0084 first change address", () => {
    expect(
      deriveBtcAddressAt(parsed.normalizedXpub, "p2wpkh", 1, 0).address,
    ).toBe("bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el");
  });

  it("previews receive addresses as bc1q", () => {
    const prev = previewReceiveAddresses(parsed.normalizedXpub, "p2wpkh", 3);
    expect(prev).toHaveLength(3);
    expect(prev.every((a) => a.address.startsWith("bc1q"))).toBe(true);
  });

  it("computes 8-char BIP32 fingerprint", () => {
    const fp = bip32FingerprintFromXpub(parsed.normalizedXpub);
    expect(fp).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("planGapScan / gap window", () => {
  it("starts at 0..gap-1 when nothing used", () => {
    const p = planGapScan({ gapLimit: 20 });
    expect(p.receiveFrom).toBe(0);
    expect(p.receiveThrough).toBe(19);
  });

  it("extends through highestUsed + gap", () => {
    const p = planGapScan({ highestReceiveUsed: 5, gapLimit: 20 });
    expect(p.receiveFrom).toBe(0);
    expect(p.receiveThrough).toBe(25);
  });

  it("indexWithinGapWindow extends when high-water rises mid-scan", () => {
    let highest = -1;
    expect(indexWithinGapWindow(19, highest, 20)).toBe(true);
    expect(indexWithinGapWindow(20, highest, 20)).toBe(false);
    highest = 19;
    expect(indexWithinGapWindow(20, highest, 20)).toBe(true);
    expect(indexWithinGapWindow(39, highest, 20)).toBe(true);
    expect(indexWithinGapWindow(40, highest, 20)).toBe(false);
  });
});

describe("collectGapScanIndices (iterative Electrum gap)", () => {
  it("stops after gap empty addresses when nothing used", () => {
    const { indices, highestUsed } = collectGapScanIndices({
      isUsed: () => false,
      gapLimit: 20,
    });
    expect(highestUsed).toBe(-1);
    expect(indices).toEqual([...Array(20).keys()]); // 0..19
  });

  it("extends when activity sits at the edge of the window", () => {
    // Only index 19 is used → window must grow to 19+20 = 39
    const used = new Set([19]);
    const { indices, highestUsed } = collectGapScanIndices({
      isUsed: (i) => used.has(i),
      gapLimit: 20,
    });
    expect(highestUsed).toBe(19);
    expect(indices[0]).toBe(0);
    expect(indices[indices.length - 1]).toBe(39);
    expect(indices).toHaveLength(40);
  });

  it("keeps extending for dense activity (0..50 all used)", () => {
    const { indices, highestUsed } = collectGapScanIndices({
      isUsed: (i) => i <= 50,
      gapLimit: 20,
      maxIndex: 200,
    });
    expect(highestUsed).toBe(50);
    expect(indices[indices.length - 1]).toBe(70); // 50 + 20
    expect(indices).toHaveLength(71);
  });

  it("respects maxIndex ceiling", () => {
    const { indices, highestUsed } = collectGapScanIndices({
      isUsed: (i) => i === 5,
      gapLimit: 20,
      maxIndex: 10,
    });
    expect(highestUsed).toBe(5);
    expect(indices[indices.length - 1]).toBe(10);
  });

  it("resumes from prior high-water without shrinking the window", () => {
    // Prior sync found up to 30; re-scan still covers 0..50
    const { indices, highestUsed } = collectGapScanIndices({
      isUsed: (i) => i === 30 || i === 40,
      gapLimit: 20,
      initialHighest: 30,
    });
    expect(highestUsed).toBe(40);
    expect(indices[0]).toBe(0);
    expect(indices[indices.length - 1]).toBe(60);
  });
});

describe("satsToBtcQuantity", () => {
  it("formats whole and fractional sats", () => {
    expect(satsToBtcQuantity(100_000_000)).toBe("1");
    expect(satsToBtcQuantity(1)).toBe("0.00000001");
    expect(satsToBtcQuantity(50_000_000)).toBe("0.5");
  });
});
