"use client";

import { useCallback, useRef, useState } from "react";

import {
  classifyImportFileFromFile,
  type ImportFileLane,
  type ImportUnsupportedReason,
} from "@/lib/captain/import/import-lane-sniff-shared";
import {
  isImportFileTooLarge,
  MAX_IMPORT_LABEL,
} from "@/lib/captain/import/import-limits";
import type { ImportWizardStep } from "@/lib/captain/import/import-preview-shared";
import type { ImportWizardMode } from "@/lib/captain/import/import-wizard-shared";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import {
  openBankStatementImport,
  snapshotImportFiles,
} from "@/lib/captain/import/quick-import-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

export type UnsupportedImportFile = {
  fileName: string;
  reason: ImportUnsupportedReason;
};

export function useImportFileRouter(input: {
  mode: ImportWizardMode;
  broker: BrokerPresetId;
  syncMode: (next: ImportWizardMode) => void;
  setStep: (next: ImportWizardStep) => void;
  loadPreview: (file: File) => Promise<void>;
  fileTooLargeMessage: (maxSize: string) => string;
}) {
  const { mode, broker, syncMode, setStep, loadPreview, fileTooLargeMessage } =
    input;
  const routeRequestRef = useRef(0);
  const [pendingAmbiguousFiles, setPendingAmbiguousFiles] = useState<
    File[] | null
  >(null);
  const [unsupportedFile, setUnsupportedFile] =
    useState<UnsupportedImportFile | null>(null);

  const resetFileRouter = useCallback(() => {
    routeRequestRef.current += 1;
    setPendingAmbiguousFiles(null);
    setUnsupportedFile(null);
  }, []);

  /**
   * Drop-first unified router: classify any broker or bank file and route
   * directly to the right parser, ask calmly when ambiguous, or show tailored
   * export guidance for unsupported types (PDF / Excel / non-CAMT ZIP).
   */
  const receiveImportFiles = useCallback(
    async (list: FileList | File[]) => {
      const files = snapshotImportFiles(list);
      const first = files[0];
      if (!first) return;

      const requestId = ++routeRequestRef.current;
      setPendingAmbiguousFiles(null);
      setUnsupportedFile(null);

      if (files.some((item) => isImportFileTooLarge(item.size))) {
        toast.error(fileTooLargeMessage(MAX_IMPORT_LABEL));
        return;
      }

      let classification: Awaited<
        ReturnType<typeof classifyImportFileFromFile>
      >;
      try {
        classification = await classifyImportFileFromFile(first);
      } catch {
        if (routeRequestRef.current !== requestId) return;
        setPendingAmbiguousFiles(files);
        setStep("choose");
        return;
      }

      if (routeRequestRef.current !== requestId) return;

      if (classification.kind === "unsupported") {
        setUnsupportedFile({
          fileName: first.name,
          reason: classification.reason,
        });
        setStep("choose");
        return;
      }

      if (classification.kind === "lane") {
        if (classification.lane === "cash") {
          if (mode !== "cash") syncMode("cash");
          openBankStatementImport(files);
          return;
        }
        if (mode !== "portfolio") syncMode("portfolio");
        await loadPreview(first);
        return;
      }

      // Ambiguous file: respect explicit broker preset in Options; otherwise ask once.
      if (broker !== "auto") {
        if (mode !== "portfolio") syncMode("portfolio");
        await loadPreview(first);
        return;
      }

      setPendingAmbiguousFiles(files);
      setStep("choose");
    },
    [broker, fileTooLargeMessage, loadPreview, mode, setStep, syncMode],
  );

  const chooseAmbiguousLane = useCallback(
    (lane: ImportFileLane) => {
      routeRequestRef.current += 1;
      const files = pendingAmbiguousFiles;
      if (!files?.length) return;
      setPendingAmbiguousFiles(null);
      if (lane === "cash") {
        if (mode !== "cash") syncMode("cash");
        openBankStatementImport(files);
        return;
      }
      if (mode !== "portfolio") syncMode("portfolio");
      const first = files[0];
      if (first) {
        void loadPreview(first);
      }
    },
    [loadPreview, mode, pendingAmbiguousFiles, syncMode],
  );

  return {
    pendingAmbiguousFiles,
    setPendingAmbiguousFiles,
    unsupportedFile,
    setUnsupportedFile,
    receiveImportFiles,
    chooseAmbiguousLane,
    resetFileRouter,
  };
}
