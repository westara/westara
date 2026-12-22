"use client";

import { useCallback, useEffect, useState } from "react";

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { AccountMergeOpenBatch } from "@/lib/captain/accounts/account-merge-preview-shared";

async function fetchOpenAccountMerges(): Promise<AccountMergeOpenBatch[]> {
  try {
    const data = await captainFetchJson<{
      batches?: AccountMergeOpenBatch[];
    }>("/api/accounts/merge");
    return data.batches ?? [];
  } catch {
    return [];
  }
}

export function useOpenAccountMerges() {
  const [batches, setBatches] = useState<AccountMergeOpenBatch[]>([]);

  const reload = useCallback(async () => {
    setBatches(await fetchOpenAccountMerges());
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchOpenAccountMerges().then((next) => {
      if (!cancelled) setBatches(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return { batches, reload };
}
