/**
 * Self-host tip addresses: hide empty or REPLACE_ME values, build QR payloads.
 */

export type SelfHostTipAddresses = {
  btc: string | null;
  lightning: string | null;
};

export type SelfHostTipMethod = "lightning" | "onchain";

/** Null while the value is empty or still a REPLACE_ME placeholder. */
export function visibleTipAddress(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.startsWith("REPLACE_ME")) return null;
  return trimmed;
}

export function resolveSelfHostTipAddresses(raw: {
  btc?: string | null;
  lightning?: string | null;
}): SelfHostTipAddresses | null {
  const btc = visibleTipAddress(raw.btc);
  const lightning = visibleTipAddress(raw.lightning);
  if (!btc && !lightning) return null;
  return { btc, lightning };
}

/** Lightning as `lightning:<value>` unless a scheme is already present. */
export function lightningQrPayload(value: string): string {
  return /^lightning:/i.test(value) ? value : `lightning:${value}`;
}

/** On-chain as `bitcoin:<address>` unless a scheme is already present. */
export function onchainQrPayload(value: string): string {
  return /^bitcoin:/i.test(value) ? value : `bitcoin:${value}`;
}

export function tipQrPayload(method: SelfHostTipMethod, value: string): string {
  return method === "lightning"
    ? lightningQrPayload(value)
    : onchainQrPayload(value);
}
