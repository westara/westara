"use client";

import { buildSettingsBillingBitcoinHref } from "@captain/billing-shared";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { CaptainNotices } from "@/components/captain/notices/captain-notices";
import { runBankNoticeAction } from "@/components/captain/notices/notice-actions-client";
import {
  accountsSurfaceNoticeDrafts,
  billingNoticeDrafts,
  bridgeNoticeDrafts,
  importNoticeDrafts,
  type NoticeAccountRef,
  type NoticeBankConnection,
} from "@/lib/captain/notices/notice-sources-shared";
import type { NoticeDraft } from "@/lib/captain/notices/notices-shared";

export function BudgetCompanionNotices({
  surface,
  drafts,
}: {
  surface: "budget" | "spend" | "contracts";
  drafts: readonly NoticeDraft[];
}) {
  const router = useRouter();
  return (
    <CaptainNotices
      surface={surface}
      drafts={drafts}
      onHintLink={(draft) => {
        if (draft.href) router.push(draft.href);
      }}
    />
  );
}

export function AccountsPageNotices({
  rows,
  connections,
  householdId,
  onOpenAccount,
  onSynced,
}: {
  rows: readonly NoticeAccountRef[];
  connections: readonly NoticeBankConnection[];
  householdId: string | null;
  onOpenAccount: (accountId: string) => void;
  onSynced: () => void | Promise<void>;
}) {
  const drafts = useMemo(
    () =>
      accountsSurfaceNoticeDrafts({
        connections,
        accounts: rows,
        now: new Date(),
        householdId,
      }),
    [connections, householdId, rows],
  );

  return (
    <CaptainNotices
      surface="accounts"
      drafts={drafts}
      onAction={async (draft) => {
        if (draft.copyKey === "sync" && draft.opensAccount && draft.accountId) {
          onOpenAccount(draft.accountId);
          return;
        }
        await runBankNoticeAction(draft, "accounts");
        if (draft.copyKey === "sync") await onSynced();
      }}
    />
  );
}

export function BridgeNoticeSlot({
  hasWatchOnly,
  householdId,
}: {
  hasWatchOnly: boolean;
  householdId: string | null;
}) {
  const drafts = useMemo(
    () => bridgeNoticeDrafts(hasWatchOnly, householdId),
    [hasWatchOnly, householdId],
  );
  return <CaptainNotices surface="bridge" drafts={drafts} />;
}

export function BillingPageNotices({
  isOwner,
  planId,
  subscriptionStatus,
  householdId,
  paymentMethod,
  pendingBtcpayInvoiceId,
  onOpenPortal,
  onShowPlans,
}: {
  isOwner: boolean;
  planId: string;
  subscriptionStatus: string | null;
  householdId: string;
  paymentMethod: "stripe" | "btcpay" | null;
  pendingBtcpayInvoiceId: string | null;
  onOpenPortal: () => void | Promise<void>;
  onShowPlans: () => void;
}) {
  const drafts = useMemo(
    () =>
      billingNoticeDrafts({
        isOwner,
        planId,
        subscriptionStatus,
        householdId,
      }),
    [householdId, isOwner, planId, subscriptionStatus],
  );

  return (
    <CaptainNotices
      surface="billing"
      drafts={drafts}
      onHintLink={(draft) => {
        if (draft.copyKey === "family") onShowPlans();
      }}
      onAction={async (draft) => {
        if (draft.copyKey !== "payment") return;
        if (paymentMethod === "btcpay") {
          window.location.assign(
            buildSettingsBillingBitcoinHref(pendingBtcpayInvoiceId ?? ""),
          );
          return;
        }
        await onOpenPortal();
      }}
    />
  );
}

export function IntegrationsPageNotices({
  connections,
  householdId,
}: {
  connections: readonly NoticeBankConnection[];
  householdId: string | null;
}) {
  const router = useRouter();
  const drafts = useMemo(
    () =>
      accountsSurfaceNoticeDrafts({
        connections,
        accounts: [],
        now: new Date(),
        householdId,
      }),
    [connections, householdId],
  );

  return (
    <CaptainNotices
      surface="integrations"
      drafts={drafts}
      onAction={async (draft) => {
        await runBankNoticeAction(draft, "integrations");
        if (draft.copyKey === "sync") router.refresh();
      }}
    />
  );
}

export function ImportPageNotices({
  step,
  issueCount,
  fileId,
  onShowIssues,
}: {
  step: string;
  issueCount: number;
  fileId: string;
  onShowIssues: () => void;
}) {
  const drafts = useMemo(
    () => importNoticeDrafts({ step, issueCount, fileId }),
    [fileId, issueCount, step],
  );
  const pending = useRef(false);

  useEffect(() => {
    if (!pending.current || step !== "inspect") return;
    pending.current = false;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    requestAnimationFrame(() => {
      document.getElementById("import-issues")?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "start",
      });
    });
  }, [step]);

  return (
    <CaptainNotices
      surface="import"
      drafts={drafts}
      onAction={(draft: NoticeDraft) => {
        if (draft.copyKey !== "importReview") return;
        pending.current = true;
        onShowIssues();
        if (step === "inspect") {
          const reduce = window.matchMedia(
            "(prefers-reduced-motion: reduce)",
          ).matches;
          requestAnimationFrame(() => {
            document.getElementById("import-issues")?.scrollIntoView({
              behavior: reduce ? "auto" : "smooth",
              block: "start",
            });
          });
          pending.current = false;
        }
      }}
    />
  );
}
