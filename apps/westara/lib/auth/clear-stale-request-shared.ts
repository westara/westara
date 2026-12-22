/**
 * Same-origin gate for /auth/clear-stale.
 * A cross-site GET must not expire the session cookie (logout CSRF).
 */

const LOCAL_CLEAR_STALE_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|::1)$/i;

/** Host is hostname plus an optional port. A bare hostname does not keep the bind port. */
function splitClearStaleHost(
  host: string,
): { hostname: string; port: string } | null {
  if (!/^[a-zA-Z0-9.[\]:-]+$/.test(host)) return null;
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    if (end < 1) return null;
    const hostname = host.slice(1, end);
    const rest = host.slice(end + 1);
    if (rest === "") return { hostname, port: "" };
    if (!/^:\d+$/.test(rest)) return null;
    return { hostname, port: rest.slice(1) };
  }
  const colon = host.lastIndexOf(":");
  if (colon === -1) return { hostname: host, port: "" };
  const port = host.slice(colon + 1);
  if (!/^\d+$/.test(port)) return null;
  return { hostname: host.slice(0, colon), port };
}

/** Next standalone uses the bind hostname in request.url (e.g. 0.0.0.0).
 * Host is the browser-facing authority; do not trust forwarded-host or Origin
 * to choose the authority against which we validate a request.
 * A public Host with no port is https: the bind URL is http on the container port.
 */
export function clearStaleRequestUrl(request: {
  url: string;
  headers: { get(name: string): string | null };
}): URL {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (!host) return url;
  const parsed = splitClearStaleHost(host);
  if (!parsed?.hostname) return url;
  url.hostname = parsed.hostname;
  url.port = parsed.port;
  if (
    !parsed.port &&
    url.protocol === "http:" &&
    !LOCAL_CLEAR_STALE_HOST.test(parsed.hostname)
  ) {
    url.protocol = "https:";
  }
  return url;
}

export type ClearStaleOriginVerdict = "allow" | "reject";

/**
 * Allow same-origin navigations and POSTs. Reject Sec-Fetch-Site: cross-site
 * and an Origin/Referer that does not match this request's origin.
 * Headerless POST (no Sec-Fetch-Site, Origin, or Referer) is reject — browsers
 * always send at least one of those on a real same-origin form POST.
 */
export function classifyClearStaleRequest(request: {
  url: string;
  method: string;
  headers: { get(name: string): string | null };
}): ClearStaleOriginVerdict {
  const url = clearStaleRequestUrl(request);
  const site = (request.headers.get("sec-fetch-site") ?? "").toLowerCase();
  if (site === "cross-site") return "reject";

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    try {
      if (new URL(originHeader).origin !== url.origin) return "reject";
    } catch {
      return "reject";
    }
  }

  const referer = request.headers.get("referer");
  if (!originHeader && referer) {
    try {
      if (new URL(referer).origin !== url.origin) return "reject";
    } catch {
      return "reject";
    }
  }

  // same-site is not same-origin. A sibling host with no Referer must not
  // receive the auto-POST lander. A typed URL sends Sec-Fetch-Site: none.
  if (site === "same-site" && !originHeader && !referer) return "reject";

  if (request.method.toUpperCase() === "POST") {
    const headerless = !site && !originHeader && !referer;
    if (headerless) return "reject";
  }

  return "allow";
}

/** Auto-POST lander so Server Component redirects still clear via POST. */
export function clearStaleAutoPostHtml(actionPath: string): string {
  const action = actionPath.replace(/[^a-zA-Z0-9/_-]/g, "");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="robots" content="noindex"/>
<meta http-equiv="Cache-Control" content="private, no-store"/>
<title>Signing out</title>
</head>
<body>
<form id="clear-stale" method="POST" action="${action}">
<button type="submit">Continue</button>
</form>
<script>
try { document.getElementById("clear-stale").submit(); } catch (e) {}
</script>
</body>
</html>`;
}
