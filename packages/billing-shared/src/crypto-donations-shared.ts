/** Client-safe Bitcoin / Liquid / Lightning donation helpers. */

export type CryptoDonationMethod = "lightning" | "bitcoin" | "liquid";

export type CryptoDonationOption = {
  method: CryptoDonationMethod;
  label: string;
  hint: string;
  displayValue: string;
  qrPayload: string;
};

export function buildLightningQrPayload(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  if (/^lightning:/i.test(trimmed)) return trimmed;
  if (/^lnurl/i.test(trimmed) || trimmed.includes("@")) {
    return trimmed.includes("@") ? `lightning:${trimmed}` : trimmed;
  }
  return `lightning:${trimmed}`;
}

export function buildBitcoinQrPayload(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  if (/^bitcoin:/i.test(trimmed)) return trimmed;
  return `bitcoin:${trimmed}`;
}

export function buildLiquidQrPayload(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  if (/^liquidnetwork:/i.test(trimmed) || /^liquid:/i.test(trimmed)) {
    return trimmed;
  }
  return `liquidnetwork:${trimmed}`;
}

export function stripUriScheme(value: string): string {
  return value.replace(/^(bitcoin|liquidnetwork|liquid|lightning):/i, "");
}

export function buildCryptoDonationOptions(input: {
  lightningUri?: string | null;
  bitcoinAddress?: string | null;
  liquidAddress?: string | null;
}): CryptoDonationOption[] {
  const options: CryptoDonationOption[] = [];

  const lightning = input.lightningUri?.trim();
  if (lightning) {
    options.push({
      method: "lightning",
      label: "Lightning",
      hint: "Preferred: instant, low fees. Scan with any Lightning wallet.",
      displayValue: stripUriScheme(lightning),
      qrPayload: buildLightningQrPayload(lightning),
    });
  }

  const bitcoin = input.bitcoinAddress?.trim();
  if (bitcoin) {
    options.push({
      method: "bitcoin",
      label: "Bitcoin BTC",
      hint: "On-chain Bitcoin BTC: confirm in your wallet before sending.",
      displayValue: stripUriScheme(bitcoin),
      qrPayload: buildBitcoinQrPayload(bitcoin),
    });
  }

  const liquid = input.liquidAddress?.trim();
  if (liquid) {
    options.push({
      method: "liquid",
      label: "Liquid",
      hint: "Liquid Network: fast confidential Bitcoin BTC on a sidechain.",
      displayValue: stripUriScheme(liquid),
      qrPayload: buildLiquidQrPayload(liquid),
    });
  }

  return options;
}

export function hasCryptoDonationOptions(
  options: CryptoDonationOption[],
): boolean {
  return options.length > 0;
}
