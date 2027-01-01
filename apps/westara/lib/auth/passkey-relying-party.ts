import "server-only";

export type PasskeyRelyingParty = {
  /** Host the passkeys belong to, e.g. `app.westara.io`. */
  id: string;
  origin: string;
  name: string;
};

const IP_HOST = /^(?:\d{1,3}(?:\.\d{1,3}){3}|\[.*\])$/;

/**
 * Host and origin come from the configured app address, never from the
 * request. Browsers allow passkeys on a named host over https, or on
 * localhost. Anything else has no passkeys: null.
 */
export function passkeyRelyingParty(
  env: Record<string, string | undefined> = process.env,
): PasskeyRelyingParty | null {
  const raw = (env.NEXTAUTH_URL || env.AUTH_URL || "").trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const { hostname, origin, protocol } = url;
  if (!hostname || IP_HOST.test(hostname)) return null;
  const local = hostname === "localhost" || hostname.endsWith(".localhost");
  if (protocol !== "https:" && !(protocol === "http:" && local)) return null;
  return { id: hostname, origin, name: "Westara" };
}
