/**
 * Public rows for `list_illiquid_assets`.
 *
 * Sachwerte the accounts list shows: name, category, value in the asset
 * currency, and ownership. Own and joint only. Partner-private accounts
 * stay out. A statement book (Fonds) is not a row. Finanzwerte and a
 * Portemonnaie stay on their own tools.
 *
 * Free-text notes are not a field. A name or category that would reveal a
 * special category is replaced. The value stays. Joint stays replaced.
 *
 * When Sachwerte are off in the app, the tool returns an empty list and
 * {@link mcpIlliquidPreferenceOffNote}. It does not invent values.
 */

import { illiquidFormPickId } from "@/lib/captain/accounts/account-form-type-picker-shared";
import {
  isIlliquidAccountType,
  parseIlliquidPhysicalMeta,
  parseOptionalNonNegativeAmount,
} from "@/lib/captain/accounts/illiquid-shared";
import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  mcpTextHitsArt9,
  mcpUnreadableBookField,
  roundMcpAmount,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpHouseholdAccountVisible,
} from "@/lib/captain/mcp/mcp-data-filters";
import { normalizeAccountAttribution } from "@/lib/household/attribution-shared";

/** Name used when the stored title would reveal a special category or did not decrypt. */
export const MCP_ILLIQUID_MASKED_NAME = "Asset";

/** Category used when the kind itself would reveal a special category. */
export const MCP_ILLIQUID_MASKED_CATEGORY = "Asset";

/**
 * Shown when the captain has not turned Sachwerte on.
 * No count and no amount.
 */
export const MCP_ILLIQUID_PREFERENCE_OFF_NOTE =
  "Sachwerte are turned off in the app, so this list is empty.";

export const MCP_ILLIQUID_PREFERENCE_OFF_NOTE_DE =
  "Sachwerte sind in der App ausgeschaltet, deshalb ist diese Liste leer.";

const NAME_MAX = 80;

/** Kind the Sachwerte form shows. `property` is `home`. Other is `misc`. */
export const MCP_ILLIQUID_CATEGORIES = [
  "home",
  "land",
  "vehicle",
  "valuable",
  "misc",
] as const;

export type McpIlliquidCategory = (typeof MCP_ILLIQUID_CATEGORIES)[number];

export type McpIlliquidOwnership = "own" | "joint";

/** One Sachwert before the public projection. Notes are not on this row. */
export type McpIlliquidAssetSource = {
  id: string;
  userId: string;
  householdId: string | null;
  /** Decrypted account name. */
  name: string | null;
  /** Name as stored, so a sealed field can fail closed. */
  rawName?: string | null;
  attribution: string;
  accountType: string | null;
  /** `accounts.illiquid_meta`. Used only to tell land and other apart. */
  illiquidMeta: unknown;
  nativeCurrency: string | null;
  isActive: boolean;
  statementBook: boolean;
  /** Typed value the Sachwerte list shows. Null when unset. */
  yourValue: number | string | null;
};

export type McpIlliquidAssetPublic = {
  id: string;
  name: string;
  category: string;
  value: number | null;
  currency: string;
  ownership: McpIlliquidOwnership;
};

export type McpIlliquidAssetsPage = {
  assets: McpIlliquidAssetPublic[];
  /** Art. 9 grant-state note. No count and no amount. */
  note: string;
  /** Set only when Sachwerte are off. Otherwise null. */
  preferenceNote: string | null;
  truncated: boolean;
  total: number;
};

export function mcpIlliquidPreferenceOffNote(locale?: string | null): string {
  return locale?.toLowerCase().startsWith("de") === true
    ? MCP_ILLIQUID_PREFERENCE_OFF_NOTE_DE
    : MCP_ILLIQUID_PREFERENCE_OFF_NOTE;
}

/** Empty list for a captain who has not turned Sachwerte on. */
export function mcpIlliquidPreferenceOffPage(
  note: string,
  locale?: string | null,
): McpIlliquidAssetsPage {
  return {
    assets: [],
    note,
    preferenceNote: mcpIlliquidPreferenceOffNote(locale),
    truncated: false,
    total: 0,
  };
}

export function mcpIlliquidOwnership(
  attribution: string | null | undefined,
): McpIlliquidOwnership {
  return normalizeAccountAttribution(attribution) === "joint" ? "joint" : "own";
}

/**
 * Form kind the app shows. Null when the account is not a Sachwert.
 * Land is stored as `home`. Other is stored as `valuable`.
 */
export function mcpIlliquidCategory(input: {
  accountType: string | null;
  illiquidMeta: unknown;
}): McpIlliquidCategory | null {
  if (!isIlliquidAccountType(input.accountType)) return null;
  const meta = parseIlliquidPhysicalMeta(input.illiquidMeta);
  return illiquidFormPickId({
    accountType: input.accountType ?? "",
    siteKind: meta.siteKind ?? null,
    itemKind: meta.itemKind ?? null,
  });
}

function publicCurrency(value: string | null | undefined): string {
  const code = value?.trim().toUpperCase() || "EUR";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

function publicValue(raw: number | string | null | undefined): number | null {
  const parsed = parseOptionalNonNegativeAmount(raw);
  if (parsed == null) return null;
  return roundMcpAmount(parsed);
}

function ownUnmasked(input: {
  userId: string;
  actorUserId: string;
  attribution: string;
  unmaskOwn: boolean;
}): boolean {
  if (!input.unmaskOwn) return false;
  const attribution = normalizeAccountAttribution(input.attribution);
  return (
    input.userId === input.actorUserId &&
    (attribution === "mine" || attribution === "unassigned")
  );
}

/**
 * Asset title. An Art. 9 hit stays masked unless this token's consent is
 * on and the account is the holder's own. Joint stays masked.
 */
export function mcpIlliquidPublicName(input: {
  name: string | null;
  rawName?: string | null;
  userId: string;
  actorUserId: string;
  attribution: string;
  unmaskOwn: boolean;
}): string {
  const raw = input.rawName ?? input.name;
  if (mcpUnreadableBookField(raw, input.name)) return MCP_ILLIQUID_MASKED_NAME;
  const cleaned = redactIbanLikeTokens(input.name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  if (!cleaned) return MCP_ILLIQUID_MASKED_NAME;
  if (!mcpTextHitsArt9(cleaned)) return cleaned;
  if (ownUnmasked(input)) return cleaned;
  return MCP_ILLIQUID_MASKED_NAME;
}

/** Category label. An Art. 9 hit is replaced the same way as the name. */
export function mcpIlliquidPublicCategory(input: {
  category: string;
  userId: string;
  actorUserId: string;
  attribution: string;
  unmaskOwn: boolean;
}): string {
  const cleaned = redactIbanLikeTokens(input.category)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  if (!cleaned) return MCP_ILLIQUID_MASKED_CATEGORY;
  if (!mcpTextHitsArt9(cleaned)) return cleaned;
  if (ownUnmasked(input)) return cleaned;
  return MCP_ILLIQUID_MASKED_CATEGORY;
}

function compareAssets(
  a: McpIlliquidAssetPublic,
  b: McpIlliquidAssetPublic,
): number {
  if (a.ownership !== b.ownership) return a.ownership === "own" ? -1 : 1;
  const byCategory = a.category.localeCompare(b.category);
  if (byCategory !== 0) return byCategory;
  const byName = a.name.localeCompare(b.name);
  if (byName !== 0) return byName;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * Visible Sachwerte rows. Partner-private accounts and Fonds are dropped.
 * The cap counts shown assets. A masked name does not drop the row.
 */
export function projectMcpIlliquidAssets(input: {
  scope: McpHouseholdBookingScope;
  assets: readonly McpIlliquidAssetSource[];
  unmaskOwn?: boolean;
  limit: number;
}): { assets: McpIlliquidAssetPublic[]; truncated: boolean; total: number } {
  const unmaskOwn = input.unmaskOwn === true;
  const shown: McpIlliquidAssetPublic[] = [];
  for (const row of input.assets) {
    if (row.statementBook) continue;
    const category = mcpIlliquidCategory(row);
    if (!category) continue;
    if (
      !mcpHouseholdAccountVisible(
        {
          id: row.id,
          userId: row.userId,
          householdId: row.householdId,
          attribution: row.attribution,
        },
        input.scope,
      )
    ) {
      continue;
    }
    shown.push({
      id: row.id,
      name: mcpIlliquidPublicName({
        name: row.name,
        rawName: row.rawName,
        userId: row.userId,
        actorUserId: input.scope.actorUserId,
        attribution: row.attribution,
        unmaskOwn,
      }),
      category: mcpIlliquidPublicCategory({
        category,
        userId: row.userId,
        actorUserId: input.scope.actorUserId,
        attribution: row.attribution,
        unmaskOwn,
      }),
      value: publicValue(row.yourValue),
      currency: publicCurrency(row.nativeCurrency),
      ownership: mcpIlliquidOwnership(row.attribution),
    });
  }
  shown.sort(compareAssets);
  const total = shown.length;
  const limit = Math.max(0, input.limit);
  if (total <= limit) {
    return { assets: shown, truncated: false, total };
  }
  return { assets: shown.slice(0, limit), truncated: true, total };
}
