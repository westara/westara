"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { useHouseholdCopy } from "@/hooks/use-household-copy";
import {
  fetchHouseholdFilterData,
  HOUSEHOLD_FILTER_QUERY_KEY,
  HOUSEHOLD_FILTER_STALE_MS,
} from "@/lib/household/household-filter-query-shared";
import {
  type HouseholdPersonFilterOption,
  labelForHouseholdPersonFilter,
} from "@/lib/household/household-person-filter-label-shared";
import { householdGivenName } from "@/lib/household/household-shared";
import {
  applyHouseholdPersonSearchParams,
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

function useHouseholdPersonFilterState(enabled = true): {
  options: HouseholdPersonFilterOption[];
  serialized: string;
  value: string;
} {
  const h = useHouseholdCopy();
  const searchParams = useSearchParams();
  // One shared read for every filter on the page (chip, AI assistant label).
  // A failed read shows no filter, as before.
  const { data } = useQuery({
    queryKey: HOUSEHOLD_FILTER_QUERY_KEY,
    queryFn: fetchHouseholdFilterData,
    enabled,
    staleTime: HOUSEHOLD_FILTER_STALE_MS,
    retry: 1,
  });
  const members = data?.members ?? null;
  const actorUserId = data?.actorUserId ?? null;

  const options = useMemo(() => {
    if (!members || members.length <= 1) return [];
    const people = members.filter((row) => row.userId !== actorUserId);
    return [
      { value: "all", label: h.filter.all },
      { value: "me", label: h.filter.me },
      ...people.map((row) => ({
        value: row.userId,
        label: householdGivenName(row.displayName),
      })),
    ];
  }, [actorUserId, h.filter.all, h.filter.me, members]);

  const serialized = serializeHouseholdPersonFilter(
    parseHouseholdPersonFilter(searchParams.get(HOUSEHOLD_PERSON_QUERY)),
  );
  const allowed = new Set(options.map((option) => option.value));
  const value = allowed.has(serialized) ? serialized : "all";

  return { options, serialized, value };
}

/** Current Me / person / All label, or `null` on solo shells. */
export function useHouseholdPersonFilterLabel(enabled = true): string | null {
  const { options, serialized } = useHouseholdPersonFilterState(enabled);
  return labelForHouseholdPersonFilter(options, serialized);
}

/**
 * Quiet Me / person / All control. Hidden for solo shells.
 * URL: `?person=me|all|<uuid>` (All omits the param).
 */
export function HouseholdPersonFilterChip() {
  const h = useHouseholdCopy();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { options, value } = useHouseholdPersonFilterState();

  if (options.length === 0) return null;

  return (
    <div
      data-testid="household-person-filter"
      className="household-person-filter"
    >
      <SegmentedControl
        aria-label={h.filter.aria}
        className="w-auto max-w-full captain-segmented--calm"
        options={options}
        value={value}
        onChange={(next) => {
          const qs = applyHouseholdPersonSearchParams(
            searchParams.toString(),
            next,
          );
          router.replace(qs ? `${pathname}?${qs}` : pathname);
        }}
      />
    </div>
  );
}
