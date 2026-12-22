"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { BankStatementImportSheet } from "@/components/captain/intelligence/bank-statement-import-sheet";
import {
  CAPTAIN_OPEN_BANK_IMPORT_EVENT,
  filesFromBankImportEvent,
  notifyBankImportSaved,
} from "@/lib/captain/import/quick-import-shared";
import {
  isOnboardingHandoffQuery,
  ONBOARDING_POST_IMPORT_PATH,
} from "@/lib/onboarding/onboarding-handoff-shared";

/** Day-0 import page with handoff query — calm Overview after bank sheet save. */
function shouldHandoffAfterBankImport(): boolean {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname;
  if (!path.startsWith("/import")) return false;
  const from = new URLSearchParams(window.location.search).get("from");
  return isOnboardingHandoffQuery(from);
}

/** Global bank statement import sheet — opened from FAB, ⌘⇧I, Import page, or ?import=1. */
export function HouseholdBankImportHost() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);

  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) setPendingFiles(null);
  }, []);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const files = filesFromBankImportEvent(event);
      if (files) setPendingFiles(files);
      else setPendingFiles(null);
      setOpen(true);
    };
    window.addEventListener(CAPTAIN_OPEN_BANK_IMPORT_EVENT, onOpen);
    return () => {
      window.removeEventListener(CAPTAIN_OPEN_BANK_IMPORT_EVENT, onOpen);
    };
  }, []);

  return (
    <BankStatementImportSheet
      open={open}
      onOpenChange={handleOpenChange}
      initialFiles={pendingFiles}
      onImportComplete={() => {
        notifyBankImportSaved();
        router.refresh();
        if (shouldHandoffAfterBankImport()) {
          router.push(ONBOARDING_POST_IMPORT_PATH);
        }
      }}
    />
  );
}
