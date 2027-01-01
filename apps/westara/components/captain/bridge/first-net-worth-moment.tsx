"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";

import {
  firstNetWorthSnapshotRecord,
  getFirstNetWorthServerSnapshot,
  readFirstNetWorthSnapshot,
  subscribeFirstNetWorthRecord,
  writeFirstNetWorthRecord,
} from "@/lib/captain/bridge/first-net-worth-client-shared";
import {
  type FirstNetWorthFacts,
  resolveFirstNetWorthCardPhase,
} from "@/lib/captain/bridge/first-net-worth-progress-shared";

/** The first total is on show, or about to be. */
export function useFirstNetWorthCelebrating(
  facts: FirstNetWorthFacts,
): boolean {
  const snapshot = useSyncExternalStore(
    subscribeFirstNetWorthRecord,
    readFirstNetWorthSnapshot,
    getFirstNetWorthServerSnapshot,
  );
  const { record } = firstNetWorthSnapshotRecord(snapshot);
  return resolveFirstNetWorthCardPhase(facts, record) === "celebrate";
}

/**
 * The first total (2026-12-25): one warm line right under the gold figure.
 * It was a card of its own above the wealth card and said the number twice.
 * Nothing to close: it stays for this visit and is used up on leaving.
 */
export function FirstNetWorthMoment({ facts }: { facts: FirstNetWorthFacts }) {
  const t = useTranslations("familyWealth");
  const celebrating = useFirstNetWorthCelebrating(facts);
  const [shown, setShown] = useState(celebrating);
  if (celebrating && !shown) setShown(true);

  useEffect(() => {
    if (!celebrating) return;
    const seen = () => writeFirstNetWorthRecord("celebrated");
    window.addEventListener("pagehide", seen);
    return () => {
      window.removeEventListener("pagehide", seen);
      seen();
    };
  }, [celebrating]);

  if (!shown) return null;
  return (
    <p
      className="bridge-first-total captain-whisper-enter"
      role="status"
      data-testid="first-net-worth-moment"
    >
      <Check className="size-3.5 shrink-0" strokeWidth={2.75} aria-hidden />
      {t("firstNetWorthCelebrateBody")}
    </p>
  );
}
