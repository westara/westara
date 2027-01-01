/**
 * Validate custom Bitcoin Esplora base URLs (SSRF-conscious).
 * Bitcoin chain data only — not a general open proxy.
 */

export type BtcIndexerUrlOk = {
  ok: true;
  /** Normalized base without trailing slash */
  baseUrl: string;
  displayHost: string;
};

export type BtcIndexerUrlErr = {
  ok: false;
  code:
    | "EMPTY"
    | "INVALID_URL"
    | "HTTP_NOT_ALLOWED"
    | "SSRF_BLOCKED"
    | "UNSUPPORTED_SCHEME";
  message: string;
};

export type BtcIndexerUrlResult = BtcIndexerUrlOk | BtcIndexerUrlErr;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.google.com",
  "instance-data",
]);

function parseIpv4Octets(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  return octets.some((n) => n > 255) ? null : octets;
}

function isNonPublicIpv4Octets([a = 0, b = 0, c = 0]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 88 && c === 99) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return a >= 224; // multicast, reserved, broadcast
}

/** Expand an IPv6 literal (no brackets, no zone) to 8 hextets, or null. */
function parseIpv6Hextets(input: string): number[] | null {
  let host = input;
  const zone = host.indexOf("%");
  if (zone >= 0) host = host.slice(0, zone);
  if (!host.includes(":")) return null;

  const lastColon = host.lastIndexOf(":");
  const maybeV4 = host.slice(lastColon + 1);
  if (maybeV4.includes(".")) {
    const v4 = parseIpv4Octets(maybeV4);
    if (!v4) return null;
    const [a = 0, b = 0, c = 0, d = 0] = v4;
    host = `${host.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const parts = host.split("::");
  if (parts.length > 2) return null;
  const parseGroup = (s: string): number[] | null => {
    if (s === "") return [];
    const out: number[] = [];
    for (const g of s.split(":")) {
      if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
      out.push(Number.parseInt(g, 16));
    }
    return out;
  };
  const head = parseGroup(parts[0] ?? "");
  if (!head) return null;
  if (parts.length === 1) return head.length === 8 ? head : null;
  const rest = parseGroup(parts[1] ?? "");
  if (!rest) return null;
  const fill = 8 - head.length - rest.length;
  if (fill < 1) return null;
  return [...head, ...new Array<number>(fill).fill(0), ...rest];
}

function embeddedIpv4(h1: number, h2: number): number[] {
  return [h1 >> 8, h1 & 0xff, h2 >> 8, h2 & 0xff];
}

function isNonPublicIpv6Hextets(h: number[]): boolean {
  const [h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0, h6 = 0, h7 = 0] = h;
  const upperZero = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0;
  // ::/128, ::1, IPv4-compatible ::a.b.c.d (deprecated)
  if (upperZero && h5 === 0) return true;
  // IPv4-mapped ::ffff:a.b.c.d
  if (upperZero && h5 === 0xffff) {
    return isNonPublicIpv4Octets(embeddedIpv4(h6, h7));
  }
  // NAT64 64:ff9b::/96
  if (
    h0 === 0x64 &&
    h1 === 0xff9b &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0
  ) {
    return isNonPublicIpv4Octets(embeddedIpv4(h6, h7));
  }
  // 6to4 2002::/16
  if (h0 === 0x2002) return isNonPublicIpv4Octets(embeddedIpv4(h1, h2));
  if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) return true; // discard
  if (h0 === 0x2001 && h1 === 0x0db8) return true; // documentation
  if (h0 === 0x2001 && h1 === 0) return true; // Teredo
  if ((h0 & 0xfe00) === 0xfc00) return true; // unique-local fc00::/7
  if ((h0 & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((h0 & 0xffc0) === 0xfec0) return true; // site-local fec0::/10
  return (h0 & 0xff00) === 0xff00; // multicast
}

/**
 * True when `ip` is an IP literal outside public unicast space (private,
 * loopback, link-local, CGNAT, ULA, multicast, unspecified, reserved), incl.
 * IPv4-mapped IPv6. Non-IP strings return false.
 */
export function isNonPublicIpAddress(ip: string): boolean {
  const h = stripBrackets(ip.trim().toLowerCase());
  const v4 = parseIpv4Octets(h);
  if (v4) return isNonPublicIpv4Octets(v4);
  const v6 = parseIpv6Hextets(h);
  if (v6) return isNonPublicIpv6Hextets(v6);
  return false;
}

/** True for anything that looks like an IP literal (v4 dotted or v6). */
export function isIpLiteralHost(host: string): boolean {
  const h = stripBrackets(host.trim().toLowerCase());
  return parseIpv4Octets(h) !== null || parseIpv6Hextets(h) !== null;
}

function stripBrackets(host: string): string {
  if (host.startsWith("[") && host.endsWith("]")) {
    return host.slice(1, -1);
  }
  return host;
}

const METADATA_BLOCKED_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata.google.com",
  "instance-data",
  "metadata",
]);

/**
 * True for an IP literal that reaches cloud metadata or link-local space:
 * 169.254.0.0/16 (also IPv4-mapped), IPv6 link-local fe80::/10, and the
 * AWS IPv6 metadata address fd00:ec2::254. Blocked even when a self-hosted
 * operator allows private LAN hosts. Non-IP strings return false.
 */
export function isMetadataIpAddress(ip: string): boolean {
  const h = stripBrackets(ip.trim().toLowerCase());
  const v4 = parseIpv4Octets(h);
  if (v4) return v4[0] === 169 && v4[1] === 254;
  const v6 = parseIpv6Hextets(h);
  if (!v6) return false;
  const [h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0, h6 = 0, h7 = 0] = v6;
  if ((h0 & 0xffc0) === 0xfe80) return true;
  if (
    h0 === 0xfd00 &&
    h1 === 0x0ec2 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0 &&
    h6 === 0 &&
    h7 === 0x254
  ) {
    return true;
  }
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0) {
    if (h5 === 0xffff || h5 === 0) {
      const [a, b] = embeddedIpv4(h6, h7);
      return a === 169 && b === 254;
    }
  }
  return false;
}

function isMetadataHost(hostname: string): boolean {
  const h = stripBrackets(hostname.toLowerCase().replace(/\.$/, ""));
  if (METADATA_BLOCKED_HOSTNAMES.has(h) || h.includes("metadata.google")) {
    return true;
  }
  return isMetadataIpAddress(h);
}

function isBlockedHost(hostname: string, allowPrivateHosts = false): boolean {
  const h = stripBrackets(hostname.toLowerCase().replace(/\.$/, ""));
  if (isMetadataHost(h)) return true;
  if (/^\d+(?:\.\d+)*$/.test(h) && !parseIpv4Octets(h)) return true;
  if (h.includes(":") && !parseIpv6Hextets(h)) return true;
  if (allowPrivateHosts) return false;
  if (BLOCKED_HOSTNAMES.has(h)) return true;
  if (
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".localhost")
  ) {
    return true;
  }
  return isNonPublicIpAddress(h);
}

/**
 * Parse and validate a custom Esplora HTTP base URL.
 * Production default: https only + public hosts only.
 * Operator-controlled env on sovereign/local, and the custom Esplora URL a
 * self-hosted admin enters, may pass `allowHttp` and `allowPrivateHosts` to
 * reach a LAN / Start9 / Umbrel Esplora node. Metadata hosts, malformed IP
 * literals, credentials, and other schemes stay blocked either way.
 */
export function parseBtcEsploraBaseUrl(
  input: string,
  options?: { allowHttp?: boolean; allowPrivateHosts?: boolean },
): BtcIndexerUrlResult {
  const raw = input.trim();
  if (!raw) {
    return { ok: false, code: "EMPTY", message: "Indexer URL is required." };
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, code: "INVALID_URL", message: "Invalid indexer URL." };
  }

  if (url.username || url.password) {
    return {
      ok: false,
      code: "INVALID_URL",
      message: "Indexer URL must not include credentials.",
    };
  }

  if (url.protocol === "http:") {
    if (!options?.allowHttp) {
      return {
        ok: false,
        code: "HTTP_NOT_ALLOWED",
        message: "Custom Bitcoin indexers must use https.",
      };
    }
  } else if (url.protocol !== "https:") {
    return {
      ok: false,
      code: "UNSUPPORTED_SCHEME",
      message: "Only https Esplora URLs are supported.",
    };
  }

  const host = url.hostname;
  if (!host || isBlockedHost(host, Boolean(options?.allowPrivateHosts))) {
    return {
      ok: false,
      code: "SSRF_BLOCKED",
      message: "This host is not allowed for custom indexers.",
    };
  }

  // Strip trailing slash; keep path if user pointed at /api
  const base = `${url.protocol}//${url.host}${url.pathname}`.replace(
    /\/+$/,
    "",
  );
  if (!base) {
    return { ok: false, code: "INVALID_URL", message: "Invalid indexer URL." };
  }

  return {
    ok: true,
    baseUrl: base,
    displayHost: url.host,
  };
}

/** Display helper when using platform default. */
export function platformIndexerDisplayHost(platformBaseUrl: string): string {
  try {
    return new URL(platformBaseUrl).host;
  } catch {
    return "platform";
  }
}
