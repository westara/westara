"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import {
  ContractsFoundAsk,
  ContractsFoundDone,
  type ContractsFoundProblem,
  ContractsFoundSheet,
  ContractsFoundShort,
} from "@/components/captain/bridge/bridge-contracts-found-views";
import { BridgeFoundContractSheet } from "@/components/captain/bridge/bridge-found-contract-sheet";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import {
  type BridgeContractsFound,
  type BridgeFoundContract,
  CONTRACTS_LATER_COOKIE,
  contractsLaterValue,
  contractsPutOff,
} from "@/lib/captain/bridge/bridge-contracts-found-shared";
import { writeBridgeHomeCookie } from "@/lib/captain/bridge/bridge-home-client";
import {
  confirmHouseholdContractsClient,
  deleteHouseholdContractClient,
  patchHouseholdContractClient,
} from "@/lib/captain/contracts/contracts-api-client";
import {
  type HouseholdContractRow,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

/** Loaded with the first „Name oder Betrag ändern“, not with the overview. */
const BudgetContractsFormSheet = dynamic(
  () =>
    import("@/components/captain/contracts/budget-contracts-form-sheet").then(
      (m) => m.BudgetContractsFormSheet,
    ),
  { ssr: false },
);

/** What is confirmed is answered first, even on a line put off before. */
function foundView(state: {
  listed: boolean;
  confirmed: boolean;
  putOff: boolean;
  tooShort: boolean;
}): "done" | "ask" | "short" | null {
  if (state.confirmed && !state.listed) return "done";
  if (state.putOff) return null;
  if (state.listed) return "ask";
  return state.tooShort ? "short" : null;
}

function FoundContractEdit({
  row,
  person,
  onClose,
  onChanged,
}: {
  row: HouseholdContractRow;
  person: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const { toastCaptainError } = useCaptainErrorToast();
  return (
    <BudgetContractsFormSheet
      open
      row={row}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onSaved={async (input) => {
        try {
          const saved = await patchHouseholdContractClient(
            row.id,
            input,
            person,
          );
          onClose();
          toast.success(t("saved"));
          onChanged();
          return saved;
        } catch (error) {
          toastCaptainError(t("saveError"), error);
          return undefined;
        }
      }}
      onDeleted={async () => {
        try {
          await deleteHouseholdContractClient(row.id, person);
          onClose();
          onChanged();
        } catch (error) {
          toastCaptainError(t("saveError"), error);
        }
      }}
    />
  );
}

type BridgeContractsFoundNoticeProps = {
  found: BridgeContractsFound;
  /** This device's "later" cookie as the server read it. */
  later: string | null;
  person: string | null;
  /** „Fixkosten im Monat“, once contracts are active. */
  fixedMonthly: number | null;
};

/**
 * Haushalt: the regular payments Westara found in the bookings, as one line
 * above the month (2026-12-26: as a card it read like one more figure).
 * „Prüfen“ opens the list; its button confirms the ones listed, and only
 * those; a row opens to say no or to correct it. It stays mounted while
 * empty, so what was just confirmed is still answered after the refresh.
 */
export function BridgeContractsFoundNotice({
  found,
  later: laterCookie,
  person,
  fixedMonthly,
}: BridgeContractsFoundNoticeProps) {
  const t = useTranslations("pages.budgetContracts");
  const router = useRouter();
  const { toastCaptainError } = useCaptainErrorToast();
  const [hidden] = useBridgeWealthAmountsHidden();
  const headingId = useId();
  const lineRef = useRef<HTMLElement>(null);
  const [later, setLater] = useState(laterCookie);
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [problem, setProblem] = useState<ContractsFoundProblem | null>(null);
  const [confirmed, setConfirmed] = useState(0);
  /** Said yes to here, until the page has them as contracts. */
  const [accepted, setAccepted] = useState<readonly string[]>([]);
  const [rejected, setRejected] = useState<readonly string[]>([]);
  /** The last one said no to, for „Rückgängig“. */
  const [undoRow, setUndoRow] = useState<HouseholdContractRow | null>(null);
  /** The last one put back with it. */
  const [putBack, setPutBack] = useState<string | null>(null);
  const [current, setCurrent] = useState<BridgeFoundContract | null>(null);
  const [sheet, setSheet] = useState<"list" | "details" | "edit" | null>(null);

  const gone = new Set([...rejected, ...accepted]);
  const rows = found.rows.filter(({ row }) => !gone.has(row.id));
  const working = busy || refreshing;
  const putOff = contractsPutOff(found, later);
  const view = foundView({
    listed: rows.length > 0 || undoRow != null,
    confirmed: confirmed > 0,
    putOff,
    tooShort: found.tooShort != null,
  });

  // The question is gone, and its list with it: no list may open by itself
  // when something new turns up later.
  if (sheet !== null && view !== "ask") setSheet(null);

  // The pressed button is gone: go on from what replaced it.
  const moved =
    view === "done" ? "done" : rows.length > 0 && sheet === null && putBack;
  useEffect(() => {
    if (moved) lineRef.current?.focus({ preventScroll: true });
  }, [moved]);

  const nameOf = (row: HouseholdContractRow) =>
    visibleContractName(row.displayName, t("untitled"));
  const refresh = () => startRefresh(() => router.refresh());

  const confirm = () =>
    withBusy(setBusy, async () => {
      try {
        const ids = rows.map(({ row }) => row.id);
        const count = await confirmHouseholdContractsClient(ids, person);
        setConfirmed(count);
        setAccepted((before) => [...before, ...ids]);
        setProblem(null);
        setUndoRow(null);
      } catch (error) {
        // Answered elsewhere in the meantime: nothing was confirmed here.
        const changed =
          error instanceof CaptainFetchError &&
          (error.status === 404 || error.status === 409);
        setProblem(changed ? "changed" : "failed");
        if (!changed) return;
      }
      refresh();
    });

  const setStatus = (
    row: HouseholdContractRow,
    status: "rejected" | "suggested",
  ) =>
    withBusy(setBusy, async () => {
      try {
        await patchHouseholdContractClient(row.id, { status }, person);
      } catch (error) {
        toastCaptainError(t("saveError"), error);
        return;
      }
      setProblem(null);
      if (status === "rejected") {
        setSheet("list");
        setRejected((ids) => [...ids, row.id]);
        setUndoRow(row);
        return;
      }
      setPutBack(`back:${row.id}`);
      setRejected((ids) => ids.filter((id) => id !== row.id));
      setUndoRow(null);
      refresh();
    });

  const putOffNow = () => {
    const value = contractsLaterValue(found);
    writeBridgeHomeCookie(CONTRACTS_LATER_COOKIE, value);
    setLater(value);
    document.getElementById("main-content")?.focus({ preventScroll: true });
  };

  return (
    <>
      {view === "short" && found.tooShort ? (
        <section
          className="bridge-dashboard-card p-0"
          aria-labelledby={headingId}
          data-contracts-found="short"
        >
          <ContractsFoundShort
            headingId={headingId}
            span={found.tooShort}
            person={person}
            working={working}
            onLater={putOffNow}
          />
        </section>
      ) : view ? (
        <section
          ref={lineRef}
          tabIndex={-1}
          className="bridge-contracts-notice"
          aria-labelledby={headingId}
          data-contracts-found={view}
        >
          {view === "done" ? (
            <ContractsFoundDone
              headingId={headingId}
              confirmed={confirmed}
              fixedMonthly={refreshing ? null : fixedMonthly}
              person={person}
            />
          ) : (
            <ContractsFoundAsk
              headingId={headingId}
              rows={rows}
              undoRow={undoRow}
              working={working}
              onReview={() => setSheet("list")}
              onUndo={(row) => void setStatus(row, "suggested")}
              onLater={putOffNow}
            />
          )}
        </section>
      ) : null}
      <ContractsFoundSheet
        open={sheet === "list"}
        // Still there while the sheet slides out after the yes.
        rows={view === "ask" ? rows : found.rows}
        problem={problem}
        undoRow={undoRow}
        working={working}
        returnFocus={() =>
          sheet !== null
            ? false
            : (lineRef.current?.querySelector<HTMLElement>("button") ??
              lineRef.current ??
              document.getElementById("main-content"))
        }
        onOpenChange={(open) => setSheet(open ? "list" : null)}
        onOpen={(entry) => {
          setCurrent(entry);
          setSheet("details");
        }}
        onUndo={(row) => void setStatus(row, "suggested")}
        onConfirm={() => void confirm()}
        onLater={putOffNow}
      />
      {current ? (
        <BridgeFoundContractSheet
          open={sheet === "details"}
          row={current.row}
          name={nameOf(current.row)}
          amountsHidden={hidden}
          busy={working}
          onOpenChange={(open) => setSheet(open ? "details" : "list")}
          onReject={() => void setStatus(current.row, "rejected")}
          onEdit={() => setSheet("edit")}
        />
      ) : null}
      {current && sheet === "edit" ? (
        <FoundContractEdit
          row={current.row}
          person={person}
          onClose={() => setSheet("list")}
          onChanged={refresh}
        />
      ) : null}
    </>
  );
}
