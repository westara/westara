/**
 * Pure helpers for the captain command palette — ranking, recents, suggestions.
 * Client UI owns rendering; this module stays free of React/DOM.
 */

export const COMMAND_PALETTE_RECENTS_KEY = "captain.command-palette.recents";
export const COMMAND_PALETTE_RECENTS_MAX = 5;

/**
 * Map legacy palette action ids → current stable ids.
 * Settings rows used to be `settings-${href}` (path/query/hash); now `settings-${catalogId}`.
 */
const LEGACY_PALETTE_RECENT_IDS: Readonly<Record<string, string>> = {
  "settings-/settings/profile": "settings-profile",
  // App focus is an in-menu toggle now — legacy recents open Profile.
  "settings-/settings/profile#profile-focus": "settings-profile",
  "settings-app-focus": "settings-profile",
  "settings-/settings/billing?source=account_menu": "settings-billing",
  "settings-/settings/billing": "settings-billing",
  "settings-/settings/household": "settings-household",
  "settings-/settings/integrations": "settings-integrations",
  "settings-/help": "settings-help",
  "settings-/import": "settings-import",
  "settings-/settings/support": "settings-support",
  // Test / pre-catalog fixtures that never shipped as href-shaped ids
  "settings-/profile": "settings-profile",
};

export type CommandPaletteRankable = {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  href?: string;
};

/** Rewrite known legacy recent ids (stable settings-* catalog ids). */
export function migratePaletteRecentId(id: string): string {
  return LEGACY_PALETTE_RECENT_IDS[id] ?? id;
}

/** Parse recents payload from localStorage (JSON string array of action ids). */
export function parsePaletteRecents(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const migrated: string[] = [];
    const seen = new Set<string>();
    for (const entry of parsed) {
      if (typeof entry !== "string" || entry.length === 0) continue;
      const id = migratePaletteRecentId(entry);
      if (seen.has(id)) continue;
      seen.add(id);
      migrated.push(id);
      if (migrated.length >= COMMAND_PALETTE_RECENTS_MAX) break;
    }
    return migrated;
  } catch {
    return [];
  }
}

/** Prepend an action id; dedupe; cap length. */
export function pushPaletteRecent(
  current: readonly string[],
  actionId: string,
  max = COMMAND_PALETTE_RECENTS_MAX,
): string[] {
  const id = actionId.trim();
  if (!id) return [...current].slice(0, max);
  return [id, ...current.filter((x) => x !== id)].slice(0, max);
}

/**
 * Context suggestions by route — action ids that should surface when the
 * query is empty (if present in the full action list).
 */
export function suggestedPaletteActionIds(
  pathname: string,
  options?: { householdFocus?: boolean; showRadarPreview?: boolean },
): string[] {
  const path = pathname || "/";
  const household = options?.householdFocus === true;
  // Radar scan action is staff-preview only — never suggest a dead slot.
  const showRadar = options?.showRadarPreview === true;

  if (path.startsWith("/fleet")) {
    if (household) return ["refresh-book", "open-ai", "quick-import"];
    return showRadar
      ? ["refresh-book", "scan-fleet", "quick-import", "open-ai"]
      : ["refresh-book", "quick-import", "open-ai"];
  }
  if (path.startsWith("/log")) {
    return ["add-transaction", "quick-import", "open-logbook", "open-ai"];
  }
  if (path.startsWith("/budget")) {
    // Book refresh (prices + due Holen). Never “Plan aktualisieren” — Plan is budget only.
    return ["quick-import", "open-ai", "refresh-book"];
  }
  if (path.startsWith("/radar")) {
    // Only staff reach /radar; still gate the suggestion on the flag.
    if (household) return ["refresh-book", "open-ai"];
    return showRadar
      ? ["scan-fleet", "refresh-book", "open-ai"]
      : ["refresh-book", "open-ai"];
  }
  if (path.startsWith("/bridge") || path === "/") {
    return household
      ? ["open-ai", "refresh-book", "resume-activation", "quick-import"]
      : ["open-ai", "refresh-book", "resume-activation", "quick-import"];
  }
  if (path.startsWith("/accounts")) {
    return ["refresh-book", "add-transaction", "open-logbook", "open-ai"];
  }
  return household
    ? ["refresh-book", "open-ai", "quick-import"]
    : ["refresh-book", "open-ai", "quick-import"];
}

export function isPrimaryNavPaletteAction(action: { id: string }): boolean {
  return action.id.startsWith("nav-");
}

/**
 * Match score for ranking (higher is better). `null` = no match.
 * Order: exact label → label prefix → label contains → keyword prefix →
 * keyword contains → group match.
 */
export function scorePaletteActionMatch(
  action: CommandPaletteRankable,
  queryLower: string,
): number | null {
  const q = queryLower.trim().toLowerCase();
  if (!q) return 0;

  const label = action.label.toLowerCase();
  const group = action.group.toLowerCase();
  const keywords = (action.keywords ?? "").toLowerCase();

  if (label === q) return 1000;
  if (label.startsWith(q)) return 900;
  const labelIdx = label.indexOf(q);
  if (labelIdx >= 0) return 700 - Math.min(labelIdx, 99);

  const keywordTokens = keywords.split(/[\s,·]+/).filter(Boolean);
  if (keywordTokens.some((k) => k === q || k.startsWith(q))) return 600;
  if (keywords.includes(q)) return 500;

  if (group === q || group.startsWith(q) || group.includes(q)) return 400;

  // Account / path-ish ids: still searchable via href fragment
  const href = action.href?.toLowerCase() ?? "";
  if (href.includes(q)) return 300;

  return null;
}

/** Filter + rank when the user is typing (account rows included). */
export function filterPaletteActionsByQuery<T extends CommandPaletteRankable>(
  actions: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...actions];

  return actions
    .map((action) => ({ action, score: scorePaletteActionMatch(action, q) }))
    .filter(
      (row): row is { action: T; score: number } =>
        row.score != null && row.score > 0,
    )
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.action.label.localeCompare(b.action.label);
    })
    .map((row) => row.action);
}

/**
 * Split a label so the UI can highlight the first case-insensitive match.
 * When query is empty or no match, returns a single non-match segment.
 * `key` is stable for React (start offset + match flag) without array indices.
 */
export function splitPaletteLabelHighlight(
  label: string,
  query: string,
): { text: string; match: boolean; key: string }[] {
  const q = query.trim();
  if (!q) return [{ text: label, match: false, key: "0-n" }];

  const idx = label.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return [{ text: label, match: false, key: "0-n" }];

  const parts: { text: string; match: boolean; key: string }[] = [];
  if (idx > 0) {
    parts.push({
      text: label.slice(0, idx),
      match: false,
      key: `0-n`,
    });
  }
  parts.push({
    text: label.slice(idx, idx + q.length),
    match: true,
    key: `${idx}-m`,
  });
  if (idx + q.length < label.length) {
    parts.push({
      text: label.slice(idx + q.length),
      match: false,
      key: `${idx + q.length}-n`,
    });
  }
  return parts;
}

/** Default mobile palette height — compact quick-search, not a second home. */
export const MOBILE_PALETTE_FILL_RATIO = 0.6;

/** Cap empty-launcher sections so open is scannable. */
export const MOBILE_PALETTE_LAUNCHER_RECENTS_MAX = 4;
export const MOBILE_PALETTE_LAUNCHER_SUGGESTED_MAX = 4;

/**
 * When recents + suggested are both empty, surface a few stable anchors
 * (not full nav). Only ids present in the action catalog are used.
 */
export const EMPTY_LAUNCHER_FALLBACK_ACTION_IDS = [
  "nav-/bridge",
  "nav-/import",
  "nav-/accounts",
] as const;

/**
 * Max height for the mobile top-sheet palette from the *visual* viewport
 * (shrinks when the soft keyboard is open). Callers apply **maxHeight only**.
 * `bottomPx` is retained for tests / bottom-sheet variants (unused by top sheet).
 */
export function measureMobilePaletteSheetLayout(args: {
  innerHeight: number;
  visualViewport: { height: number; offsetTop: number } | null | undefined;
  /** Fraction of visual height to fill (0–1). Default {@link MOBILE_PALETTE_FILL_RATIO}. */
  fillRatio?: number;
}): { maxHeightPx: number; bottomPx: number } {
  const ratio =
    args.fillRatio != null &&
    Number.isFinite(args.fillRatio) &&
    args.fillRatio > 0 &&
    args.fillRatio <= 1
      ? args.fillRatio
      : MOBILE_PALETTE_FILL_RATIO;
  const inner = args.innerHeight > 0 ? args.innerHeight : 0;
  const vv = args.visualViewport;

  if (!vv || !(vv.height > 0)) {
    const h = inner > 0 ? inner : 640;
    return {
      maxHeightPx: Math.max(200, Math.round(h * ratio)),
      bottomPx: 0,
    };
  }

  // Distance from visual viewport bottom → layout viewport bottom (keyboard / URL bar).
  const bottomPx = Math.max(0, Math.round(inner - vv.offsetTop - vv.height));
  const maxHeightPx = Math.max(
    200,
    Math.round(Math.min(vv.height * ratio, vv.height - 8)),
  );
  return { maxHeightPx, bottomPx };
}

/**
 * Whether Enter should run the active palette row.
 * Desktop: always (mouse + keyboard). Mobile: only after arrow highlight,
 * or when there is exactly one result (unambiguous).
 */
export function shouldAcceptPaletteEnter(args: {
  isMobile: boolean;
  keyboardHighlight: boolean;
  resultCount: number;
}): boolean {
  if (args.resultCount <= 0) return false;
  if (!args.isMobile) return true;
  if (args.keyboardHighlight) return true;
  return args.resultCount === 1;
}

/** Account-scoped palette rows — only when the user is typing. */
export function isAccountPaletteAction(action: { id: string }): boolean {
  return action.id.startsWith("palette-");
}

/**
 * Recents allowed on the empty launcher. Account-scoped rows stay out so
 * empty open does not re-explode into per-account actions.
 */
export function isLauncherEligibleRecentId(actionId: string): boolean {
  return !actionId.startsWith("palette-");
}

/**
 * Empty-query launcher list: recents → suggested only (unique by id).
 * Full primary nav stays out — type to find pages (not a second home screen).
 */
export function buildEmptyPaletteLauncherList<T extends CommandPaletteRankable>(
  actions: readonly T[],
  params: {
    recentIds: readonly string[];
    suggestedIds: readonly string[];
    recentsGroup: string;
    suggestedGroup: string;
    recentsMax?: number;
    suggestedMax?: number;
    /** Used only when recents+suggested yield nothing. */
    fallbackIds?: readonly string[];
  },
): T[] {
  const byId = new Map(actions.map((a) => [a.id, a]));
  const seen = new Set<string>();
  const out: T[] = [];
  const recentsMax = params.recentsMax ?? MOBILE_PALETTE_LAUNCHER_RECENTS_MAX;
  const suggestedMax =
    params.suggestedMax ?? MOBILE_PALETTE_LAUNCHER_SUGGESTED_MAX;

  const push = (id: string, group: string) => {
    if (seen.has(id)) return;
    const action = byId.get(id);
    if (!action) return;
    seen.add(id);
    out.push({ ...action, group });
  };

  let recentCount = 0;
  for (const id of params.recentIds) {
    if (recentCount >= recentsMax) break;
    if (!isLauncherEligibleRecentId(id)) continue;
    const before = seen.size;
    push(id, params.recentsGroup);
    if (seen.size > before) recentCount += 1;
  }
  let suggestedCount = 0;
  for (const id of params.suggestedIds) {
    if (suggestedCount >= suggestedMax) break;
    const before = seen.size;
    push(id, params.suggestedGroup);
    if (seen.size > before) suggestedCount += 1;
  }

  if (out.length === 0) {
    const fallbacks = params.fallbackIds ?? EMPTY_LAUNCHER_FALLBACK_ACTION_IDS;
    for (const id of fallbacks) {
      if (seen.has(id)) continue;
      const action = byId.get(id);
      if (!action) continue;
      seen.add(id);
      // Keep catalog group (Navigate / …) — not recents/suggested.
      out.push(action);
    }
  }

  return out;
}

/** Visible list: launcher when empty query, filtered full list when typing. */
export function resolvePaletteVisibleActions<T extends CommandPaletteRankable>(
  actions: readonly T[],
  query: string,
  launcher: {
    recentIds: readonly string[];
    suggestedIds: readonly string[];
    recentsGroup: string;
    suggestedGroup: string;
  },
): T[] {
  if (query.trim()) {
    return filterPaletteActionsByQuery(actions, query);
  }
  return buildEmptyPaletteLauncherList(actions, launcher);
}
