import {
  type FleetViewMode,
  parseFleetNeedsFeedFromParams,
  parseFleetPreciousMetalFromParams,
  parseFleetViewMode,
} from "@/lib/captain/fleet/fleet-shared";

/** Last Holdings sleeve. Read on the server so the first paint matches. */
export const FLEET_SLEEVE_VIEW_COOKIE = "fleet-sleeve-view";

const FLEET_SLEEVE_VIEW_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const FLEET_SLEEVE_VIEWS = new Set<FleetViewMode>([
  "all",
  "equities",
  "cash",
  "btc",
  "xbt",
  "statement",
]);

/** Anlagen when the captain has not chosen a sleeve yet. */
export const FLEET_DEFAULT_OPENING_VIEW: FleetViewMode = "equities";

export function parseFleetSleeveViewPreference(
  value: string | null | undefined,
): FleetViewMode | null {
  // Bitcoin XBT used to be its own sleeve. It opens with Bitcoin BTC.
  if (value === "xbt") return "btc";
  if (value && FLEET_SLEEVE_VIEWS.has(value as FleetViewMode)) {
    return value as FleetViewMode;
  }
  return null;
}

/**
 * Sleeve for this visit. An explicit `view`, a highlight symbol, or an
 * equity-only filter wins. Otherwise the last choice, or Anlagen.
 * A deep link does not count as a saved choice — callers persist only
 * when the captain changes the sleeve.
 */
export function resolveFleetOpeningView(args: {
  search: URLSearchParams | string;
  highlightSymbol?: string;
  stored?: string | null;
}): FleetViewMode {
  const params =
    typeof args.search === "string"
      ? new URLSearchParams(args.search)
      : args.search;
  const explicit = parseFleetSleeveViewPreference(params.get("view"));
  if (explicit) return explicit;

  const highlight = args.highlightSymbol?.trim() || params.get("highlight");
  if (highlight?.trim()) return parseFleetViewMode(params, highlight);

  if (
    parseFleetNeedsFeedFromParams(params) ||
    parseFleetPreciousMetalFromParams(params)
  ) {
    return "equities";
  }

  return (
    parseFleetSleeveViewPreference(args.stored) ?? FLEET_DEFAULT_OPENING_VIEW
  );
}

/**
 * Query that pins the opening sleeve onto the URL.
 * Null when `view` is already a known sleeve, or when `statement=1` must
 * stay untouched so the end-value sheet can choose Fonds itself.
 */
export function fleetOpeningViewRedirectQuery(
  search: URLSearchParams | string,
  stored: string | null | undefined,
): string | null {
  const params =
    typeof search === "string"
      ? new URLSearchParams(search)
      : new URLSearchParams(search);
  if (params.get("statement") === "1") return null;
  if (params.get("view") === "xbt") {
    params.set("view", "btc");
    return params.toString();
  }
  if (parseFleetSleeveViewPreference(params.get("view"))) return null;
  const opening = resolveFleetOpeningView({ search: params, stored });
  params.set("view", opening);
  return params.toString();
}

export function fleetPageSearchQuery(
  raw: Record<string, string | string[] | undefined>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") {
      if (value) params.append(key, value);
      continue;
    }
    if (!Array.isArray(value)) continue;
    for (const item of value) {
      if (item) params.append(key, item);
    }
  }
  return params.toString();
}

export function fleetSleeveViewCookieAssignment(mode: FleetViewMode): string {
  return `${FLEET_SLEEVE_VIEW_COOKIE}=${mode}; path=/; max-age=${FLEET_SLEEVE_VIEW_COOKIE_MAX_AGE}; samesite=lax`;
}

/** Remember the sleeve the captain just chose. A followed link does not call this. */
export function writeFleetSleeveViewPreference(mode: FleetViewMode): void {
  if (typeof document === "undefined") return;
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: next Holdings open reads this on the server
    document.cookie = fleetSleeveViewCookieAssignment(mode);
  } catch {
    // private mode
  }
}
