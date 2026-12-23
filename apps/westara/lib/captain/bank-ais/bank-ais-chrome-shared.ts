/**
 * First-paint AIS chrome. Never default to "not configured" and fetch —
 * gold Bank verbinden pops in (or empty CTAs flip gold → outline).
 */

export type BankAisConnectOffer = "connect" | "upgrade" | "unavailable";
export type BankAisEmptyBankOffer = BankAisConnectOffer | "omit";

export function bankAisChromeConfigured(
  liveConfigured: boolean | undefined,
  ssrConfigured: boolean,
): boolean {
  return liveConfigured ?? ssrConfigured;
}

/**
 * Live AIS entitled wins once status has arrived. Plan entitlements only
 * fill the gap while live is missing (trial first paint / AIS lag).
 * A stale client snapshot must not keep gold Connect after expire.
 */
export function bankAisChromeEntitled(
  liveEntitled: boolean | undefined,
  ssrEntitled: boolean,
  planEntitled?: boolean,
): boolean {
  if (liveEntitled !== undefined) return liveEntitled;
  return ssrEntitled || planEntitled === true;
}

/**
 * Gold Connect / Holen on Accounts. Platform must be live and the household
 * entitled (Solo trial, Solo, Family). Free after trial is upgrade, not gold.
 */
export function bankAisChromeLiveConnect(input: {
  liveConfigured?: boolean;
  ssrConfigured: boolean;
  liveEntitled?: boolean;
  ssrEntitled: boolean;
  planEntitled?: boolean;
}): boolean {
  return (
    bankAisChromeConfigured(input.liveConfigured, input.ssrConfigured) &&
    bankAisChromeEntitled(
      input.liveEntitled,
      input.ssrEntitled,
      input.planEntitled,
    )
  );
}

/** True when the platform can make a new bank link today, whatever the plan. */
export function bankAisOffersNewLink(status: {
  configured: boolean;
  connectsEnabled?: boolean;
}): boolean {
  return status.configured && status.connectsEnabled !== false;
}

/** Overflow / empty-path Bank verbinden — visible when entitled or AIS is on. */
export function bankAisChromeShowBankPath(
  configured: boolean,
  entitled: boolean,
): boolean {
  return configured || entitled;
}

/** Hub bank panel when nothing is linked yet. */
export function bankAisHubConnectOffer(input: {
  configured: boolean;
  entitled: boolean;
}): BankAisConnectOffer {
  if (!input.configured) return "unavailable";
  if (input.entitled) return "connect";
  return "upgrade";
}

/**
 * Empty Konten bank path. Same trichotomy as the hub, plus omit when Free
 * and AIS is off (no silent hide for entitled trial / Solo / Family).
 */
export function bankAisEmptyBankOffer(input: {
  configured: boolean;
  entitled: boolean;
}): BankAisEmptyBankOffer {
  if (!input.configured && !input.entitled) return "omit";
  return bankAisHubConnectOffer(input);
}

export type BankAisIntegrationsStripStatus = "connected" | "setup" | "idle";

/**
 * Integrationen strip. Linked remotes win over adapter-off — Konten can
 * still show Verbunden while local/new-connects are paused.
 */
export function bankAisIntegrationsStripStatus(input: {
  configured?: boolean;
  entitled?: boolean;
  connections?: readonly { status: string }[];
}): BankAisIntegrationsStripStatus {
  const connections = input.connections ?? [];
  if (connections.some((row) => row.status === "linked")) return "connected";
  if (connections.some((row) => row.status !== "revoked")) return "setup";
  if (!input.configured) return "idle";
  if (!input.entitled) return "setup";
  return "idle";
}

/** Empty Banken & Broker body. Paused new-connects is not "not available". */
export function bankAisIntegrationsShowsUnavailable(
  configured: boolean,
): boolean {
  return !configured;
}
