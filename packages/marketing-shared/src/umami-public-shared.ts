/**
 * Go-live switch for first-party Umami.
 * Marketing collects on westara.io and www.westara.io.
 * The app collects on app.westara.io when the caller passes app hosts
 * and app data-domains. Both public env vars must be set.
 * Preview deployments never load the script.
 */

export const UMAMI_SCRIPT_PATH = "/stats/script.js";
/** Same vendor script on the stats host. Not a third tracker path. */
export const UMAMI_STATS_SCRIPT_URL = "https://stats.westara.io/script.js";
/** Same-origin collect base. The tracker posts to /stats/api/send (proxied). */
export const UMAMI_COLLECT_HOST_URL = "/stats";
export const UMAMI_COLLECT_PATH = "/api/send";
export const UMAMI_OPT_OUT_KEY = "umami.disabled";
export const UMAMI_DATA_DOMAINS = "westara.io,www.westara.io";
/**
 * Pageview allow-list for app.westara.io.
 * Local hosts may load the script. They are absent here, so they do not send.
 */
export const UMAMI_APP_DATA_DOMAINS = "app.westara.io";
export const UMAMI_APP_HOSTS = [
  "app.westara.io",
  "localhost",
  "127.0.0.1",
] as const;

const PRODUCTION_HOSTS = new Set<string>([
  "westara.io",
  "www.westara.io",
  "app.westara.io",
  "localhost",
  "127.0.0.1",
]);

export type UmamiPublicConfig = {
  websiteId: string;
  /** Origin only, no trailing slash. The tracker appends /api/send. */
  host: string;
  /** Comma-separated hostnames for data-domains. Defaults to the marketing pair. */
  dataDomains?: string;
  /** First-party /stats/script.js, or the absolute stats host script. */
  scriptSrc?: string;
};

export function umamiCollectOrigin(
  host: string | null | undefined,
): string | null {
  const raw = host?.trim() ?? "";
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** First host from Host / X-Forwarded-Host, without a port. */
export function umamiRequestHostname(value: string | null | undefined): string {
  return value?.split(",")[0]?.trim().split(":")[0]?.toLowerCase() ?? "";
}

function allowedHostSet(allowedHosts: readonly string[] | null | undefined) {
  if (!allowedHosts) return PRODUCTION_HOSTS;
  const hosts = new Set<string>();
  for (const entry of allowedHosts) {
    const host = entry.trim().toLowerCase();
    if (host) hosts.add(host);
  }
  return hosts;
}

function resolveUmamiScriptSrc(value: string | null | undefined): string {
  const raw = value?.trim() ?? "";
  if (raw === UMAMI_STATS_SCRIPT_URL) return UMAMI_STATS_SCRIPT_URL;
  return UMAMI_SCRIPT_PATH;
}

/**
 * True only when both env values are set, this is not a preview deployment,
 * and the request host is allowed (marketing, the app, or local development).
 * `allowedHosts` replaces the default set. `dataDomains` is the tracker
 * allow-list and defaults to the marketing pair inside the loader.
 */
export function isUmamiTrackerEnabled(input: {
  websiteId?: string | null;
  host?: string | null;
  vercelEnv?: string | null;
  requestHostname?: string | null;
  allowedHosts?: readonly string[] | null;
  dataDomains?: string | null;
  scriptSrc?: string | null;
}): UmamiPublicConfig | null {
  if ((input.vercelEnv ?? "").trim() === "preview") return null;
  const websiteId = input.websiteId?.trim() ?? "";
  const host = umamiCollectOrigin(input.host);
  if (!websiteId || !host) return null;
  const hostname = (input.requestHostname ?? "").trim().toLowerCase();
  if (hostname && !allowedHostSet(input.allowedHosts).has(hostname)) {
    return null;
  }
  const dataDomains = input.dataDomains?.trim() ?? "";
  const scriptSrc = input.scriptSrc?.trim() ?? "";
  return {
    websiteId,
    host,
    ...(dataDomains ? { dataDomains } : {}),
    ...(scriptSrc === UMAMI_STATS_SCRIPT_URL
      ? { scriptSrc: UMAMI_STATS_SCRIPT_URL }
      : {}),
  };
}

/**
 * Inline loader. Inserts the deferred first-party script only when GPC,
 * Do Not Track, and the opt-out marker are all absent. Does not write storage.
 */
export function buildUmamiLoaderSource(config: UmamiPublicConfig): string {
  const websiteId = JSON.stringify(config.websiteId);
  const host = JSON.stringify(UMAMI_COLLECT_HOST_URL);
  const domains = JSON.stringify(
    config.dataDomains?.trim() || UMAMI_DATA_DOMAINS,
  );
  const src = JSON.stringify(resolveUmamiScriptSrc(config.scriptSrc));
  return `(function(){
var nav=navigator;
if(nav.globalPrivacyControl===true)return;
var dnt=window.doNotTrack||nav.doNotTrack||nav.msDoNotTrack;
if(dnt==="1"||dnt===1||dnt==="yes")return;
try{var marker=localStorage.getItem("umami.disabled");if(marker!=null&&marker!=="")return;}catch(e){}
var s=document.createElement("script");
s.async=false;
s.defer=true;
s.src=${src};
s.setAttribute("data-website-id",${websiteId});
s.setAttribute("data-host-url",${host});
s.setAttribute("data-exclude-search","true");
s.setAttribute("data-exclude-hash","true");
s.setAttribute("data-do-not-track","true");
s.setAttribute("data-domains",${domains});
s.setAttribute("data-performance","true");
document.head.appendChild(s);
})();`;
}
