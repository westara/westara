const STRIPE_ORIGINS = new Set([
  "https://checkout.stripe.com",
  "https://billing.stripe.com",
]);

function parseRedirectUrl(value: unknown, base?: string): URL | null {
  if (
    typeof value !== "string" ||
    !value ||
    /[\s\\]/u.test(value) ||
    Array.from(value).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    ) ||
    /%(?![0-9a-f]{2})/i.test(value) ||
    /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(value)
  )
    return null;
  try {
    const url = base ? new URL(value, base) : new URL(value);
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}

/** Public origin only: never serialize credentials, a config path or query. */
export function checkoutHttpsOrigin(value: unknown): string | null {
  const url = parseRedirectUrl(value);
  return typeof value === "string" &&
    /^https:\/\/[^/]/i.test(value) &&
    url?.protocol === "https:"
    ? url.origin
    : null;
}

/** Fail closed before either navigation or storing a reusable checkout link. */
export function validateCheckoutRedirectUrl(
  value: unknown,
  input: {
    paymentMethod: "stripe" | "btcpay";
    appOrigin: string;
    trustedBtcpayOrigin?: string | null;
  },
): string | null {
  const app = parseRedirectUrl(input.appOrigin);
  if (!app || !["https:", "http:"].includes(app.protocol)) return null;
  const relative =
    typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//");
  const url = parseRedirectUrl(value, relative ? app.origin : undefined);
  if (!url) return null;
  const internal =
    url.origin === app.origin && url.pathname === "/settings/billing/bitcoin";
  if (input.paymentMethod === "btcpay" && internal) {
    return `${url.pathname}${url.search}${url.hash}`;
  }
  if (
    typeof value !== "string" ||
    !/^https:\/\/[^/]/i.test(value) ||
    url.protocol !== "https:"
  )
    return null;
  if (input.paymentMethod === "stripe") {
    return STRIPE_ORIGINS.has(url.origin) ? url.href : null;
  }
  const trusted = checkoutHttpsOrigin(input.trustedBtcpayOrigin);
  return trusted && url.origin === trusted ? url.href : null;
}
