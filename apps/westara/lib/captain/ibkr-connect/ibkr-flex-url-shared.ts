/** Pin Flex HTTP to ndcdyn. Never follow SendRequest Url / 302 onto another host. */

export const IBKR_FLEX_PINNED_HOST = "ndcdyn.interactivebrokers.com";

export function isPinnedIbkrFlexUrl(raw: string | null | undefined): boolean {
  if (!raw?.trim()) return false;
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      url.hostname.toLowerCase() === IBKR_FLEX_PINNED_HOST &&
      url.pathname.startsWith("/AccountManagement/FlexWebService")
    );
  } catch {
    return false;
  }
}

export type IbkrFlexRedirectDecision =
  | { kind: "ok" }
  | { kind: "follow"; url: string }
  | { kind: "reject" };

/** Decide whether a Flex HTTP response may be followed. 3xx only if still pinned. */
export function ibkrFlexRedirectDecision(input: {
  requestUrl: string;
  status: number;
  location: string | null | undefined;
}): IbkrFlexRedirectDecision {
  if (input.status < 300 || input.status >= 400) return { kind: "ok" };
  const location = input.location?.trim();
  if (!location) return { kind: "reject" };
  try {
    const next = new URL(location, input.requestUrl).toString();
    if (!isPinnedIbkrFlexUrl(next)) return { kind: "reject" };
    return { kind: "follow", url: next };
  } catch {
    return { kind: "reject" };
  }
}
