import "server-only";

import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

/**
 * Institution picker reads. Does not open a Web Form.
 */

import {
  listNewConnectAggregationAdapters,
  requireNewConnectAggregationAdapter,
} from "@/lib/captain/account-aggregation/account-aggregation";
import {
  type AggregationProviderId,
  isAggregationProviderId,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { mergeAggregationInstitutionLists } from "@/lib/captain/account-aggregation/aggregation-institution-merge-shared";
import type { BankAisInstitution } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  mixBankAisVariety,
  rankBankAisSearchResults,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";

function mapRemoteInstitution(item: {
  id: string;
  name: string;
  bic: string | null;
  blz: string | null;
  city: string | null;
  logo: string | null;
  countries: readonly string[];
  transactionTotalDays: string | null;
  provider?: AggregationProviderId | null;
  groupId?: string | null;
}): BankAisInstitution {
  return {
    id: item.id,
    name: item.name,
    bic: item.bic,
    blz: item.blz ?? null,
    city: item.city ?? null,
    logo: item.logo,
    countries: [...item.countries],
    transactionTotalDays: item.transactionTotalDays,
    provider: item.provider ?? null,
    groupId: item.groupId ?? null,
  };
}

function stampInstitutionProvider(
  list: readonly {
    id: string;
    name: string;
    bic: string | null;
    blz: string | null;
    city: string | null;
    logo: string | null;
    countries: readonly string[];
    transactionTotalDays: string | null;
    groupId?: string | null;
  }[],
  provider: AggregationProviderId,
): BankAisInstitution[] {
  return list.map((item) => mapRemoteInstitution({ ...item, provider }));
}

async function listFromNewConnectAdapters(input: {
  country?: string | null;
  query?: string | null;
  groupId?: string | null;
  provider?: string | null;
  variety: boolean;
}): Promise<BankAisInstitution[]> {
  const adapters = listNewConnectAggregationAdapters();
  if (adapters.length === 0) {
    requireNewConnectAggregationAdapter();
    return [];
  }
  const hinted = isAggregationProviderId(input.provider)
    ? input.provider
    : null;
  const targets = hinted
    ? adapters.filter((adapter) => adapter.provider === hinted)
    : adapters;
  if (targets.length === 0) {
    requireNewConnectAggregationAdapter(hinted);
    return [];
  }

  const varietyGrouped = input.variety
    ? targets.filter((adapter) => adapter.listInstitutionGroups)
    : [];
  const varietyAdapters =
    input.variety && varietyGrouped.length > 0 ? varietyGrouped : targets;

  const batches = await Promise.all(
    varietyAdapters.map(async (adapter) => {
      try {
        if (input.variety && adapter.listInstitutionGroups) {
          const home = input.country?.trim().toUpperCase() || "DE";
          const [homeList, openList, deList] = await Promise.all([
            adapter.listInstitutionGroups(home),
            adapter.listInstitutionGroups(null),
            home === "DE"
              ? Promise.resolve([])
              : adapter.listInstitutionGroups("DE"),
          ]);
          const merged = [...homeList];
          const seen = new Set(merged.map((item) => item.id));
          for (const item of [...openList, ...deList]) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            merged.push(item);
          }
          return stampInstitutionProvider(merged, adapter.provider);
        }
        const search = input.query?.trim() ?? "";
        const list = await adapter.listInstitutions(
          search ? null : (input.country ?? null),
          input.query,
          input.groupId ?? null,
        );
        return stampInstitutionProvider(list, adapter.provider);
      } catch (err) {
        logger.warn("bank_ais.institutions_adapter_failed", {
          provider: adapter.provider,
          message: err instanceof Error ? err.message.slice(0, 80) : "error",
        });
        return [];
      }
    }),
  );
  return mergeAggregationInstitutionLists(batches);
}

export async function listInstitutionsForCountry(
  country?: string | null,
  query?: string | null,
  groupId?: string | null,
  provider?: string | null,
): Promise<BankAisInstitution[]> {
  await ensurePlatformRuntimeSettingsLoaded();
  const search = query?.trim() ?? "";
  const mapped = await listFromNewConnectAdapters({
    country,
    query,
    groupId,
    provider,
    variety: false,
  });
  if (!search || groupId?.trim()) return mapped;
  return rankBankAisSearchResults(mapped, country ?? "DE");
}

export async function listInstitutionVariety(
  country?: string | null,
  provider?: string | null,
): Promise<BankAisInstitution[]> {
  await ensurePlatformRuntimeSettingsLoaded();
  const home = country?.trim().toUpperCase() || "DE";
  const merged = await listFromNewConnectAdapters({
    country: home,
    variety: true,
    provider,
  });
  return mixBankAisVariety(merged, { homeCountry: home });
}
