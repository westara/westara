/**
 * The household person filter's member list, read once per page and shared by
 * every chip and label (page filter, AI assistant), not once per component.
 */

import type { QueryClient } from "@tanstack/react-query";

import type { HouseholdMemberRow } from "@/lib/household/household-shared";

export const HOUSEHOLD_FILTER_QUERY_KEY = [
  "household",
  "person-filter",
] as const;

/** Members change rarely; settings invalidate it right after a change. */
export const HOUSEHOLD_FILTER_STALE_MS = 30_000;

export type HouseholdFilterData = {
  actorUserId: string | null;
  members: HouseholdMemberRow[];
};

export async function fetchHouseholdFilterData(): Promise<HouseholdFilterData> {
  const [overviewRes, membersRes] = await Promise.all([
    fetch("/api/settings/household"),
    fetch("/api/settings/household/members"),
  ]);
  if (!overviewRes.ok || !membersRes.ok) {
    throw new Error("Could not load household members.");
  }
  const overviewData = (await overviewRes.json()) as {
    overview?: { actorUserId?: string };
  };
  const membersData = (await membersRes.json()) as {
    members?: HouseholdMemberRow[];
  };
  return {
    actorUserId: overviewData.overview?.actorUserId ?? null,
    members: membersData.members ?? [],
  };
}

/** After a member joins, leaves or changes role: every filter re-reads. */
export function invalidateHouseholdFilter(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: HOUSEHOLD_FILTER_QUERY_KEY });
}
