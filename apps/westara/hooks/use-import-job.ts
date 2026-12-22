"use client";

import { useQuery } from "@tanstack/react-query";

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import type {
  ImportJobPayload,
  ImportPersistResult,
  ImportPreview,
  ImportProgress,
} from "@/lib/captain/core/types";

export type ImportJobResponse = {
  id: string;
  status: string;
  filename: string;
  rowsTotal: number | null;
  rowsImported: number | null;
  payload: ImportJobPayload | null;
  preview: ImportPreview | null;
  persist: ImportPersistResult | null;
  message: string | null;
  error: string | null;
  progress: ImportProgress | null;
};

async function fetchImportJob(jobId: string): Promise<ImportJobResponse> {
  try {
    return await captainFetchJson<ImportJobResponse>(
      `/api/import?jobId=${encodeURIComponent(jobId)}`,
    );
  } catch (err) {
    if (err instanceof CaptainFetchError) {
      throw err;
    }
    throw new Error(
      err instanceof Error ? err.message : "Failed to load import status",
    );
  }
}

export function useImportJob(jobId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["captain", "import-job", jobId],
    queryFn: () => fetchImportJob(jobId as string),
    enabled: enabled && Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (!status || status === "completed" || status === "failed") {
        return false;
      }
      return 600;
    },
  });
}

export function isImportJobTerminal(status: string | undefined) {
  return status === "completed" || status === "failed";
}
