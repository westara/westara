import { captainDataExportFilename } from "@/lib/captain/core/data-export-filename-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

export const CAPTAIN_DATA_EXPORT_PATH = "/api/settings/export";

export type CaptainDataExportCopy = {
  success: string;
  failed: string;
};

const DEFAULT_COPY: CaptainDataExportCopy = {
  success: "Data download ready",
  failed: "Could not download data",
};

export function captainExportFilename(): string {
  return captainDataExportFilename();
}

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/filename="([^"]+)"/);
  return match?.[1] ?? null;
}

export async function fetchCaptainDataExportBlob(): Promise<{
  blob: Blob;
  filename: string;
}> {
  const res = await fetch(CAPTAIN_DATA_EXPORT_PATH);
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(payload?.error ?? DEFAULT_COPY.failed);
  }
  const blob = await res.blob();
  const filename =
    filenameFromDisposition(res.headers.get("Content-Disposition")) ??
    captainExportFilename();
  return { blob, filename };
}

export function triggerCaptainBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Datenexport (DSGVO) — fetch + blob download with toast feedback. */
export async function downloadCaptainDataExport(
  copy: Partial<CaptainDataExportCopy> = {},
  formatError?: (message: string) => string,
): Promise<void> {
  const labels = { ...DEFAULT_COPY, ...copy };
  try {
    const { blob, filename } = await fetchCaptainDataExportBlob();
    triggerCaptainBlobDownload(blob, filename);
    toast.success(labels.success);
  } catch (err) {
    const raw = err instanceof Error ? err.message : labels.failed;
    toast.error(formatError?.(raw) || raw);
  }
}
