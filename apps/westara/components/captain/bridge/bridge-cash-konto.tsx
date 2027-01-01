"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { AccountFormSheet } from "@/components/captain/accounts/account-form-sheet";
import { AccountTypeMark } from "@/components/captain/accounts/account-type-mark";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import {
  CashCreatedSheet,
  type CashCreatedWallet,
} from "@/components/captain/cash/cash-created-sheet";
import { CashDepositSheet } from "@/components/captain/cash/cash-deposit-sheet";
import { CashSpendSheet } from "@/components/captain/cash/cash-spend-sheet";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useAmountHiddenLabel } from "@/hooks/use-uebersicht-copy";
import { formatCashCardFullDate } from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import {
  cashFaceBalance,
  cashFaceWallets,
  cashMemberTotals,
} from "@/lib/captain/budget/budget-cash-members-shared";
import {
  autoBookCashClient,
  type CashOverviewClient,
  createCashWalletClient,
  getCashOverviewClient,
  promoteCashAccountClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  parseHouseholdPersonFilter,
  withHouseholdPersonQuery,
} from "@/lib/household/ledger-scope-shared";

/**
 * The household row total and the tin Ausgabe can spend differ when two
 * people each have a Portemonnaie. One cent is the same stand.
 */
export function bridgeCashKontoStandsDiffer(input: {
  memberCount: number;
  rowValue: number;
  spendStand: number;
}): boolean {
  if (input.memberCount < 2) return false;
  return (
    Math.round(input.rowValue * 100) !== Math.round(input.spendStand * 100)
  );
}

type CashKontoContextValue = {
  ready: boolean;
  cashHref: string;
  person: string | null;
  comingEnabled: boolean;
  walletsOnly: boolean;
  memberCount: number;
  spendStand: number;
  showSpend: boolean;
  actorNegative: boolean;
  hasPortemonnaieRow: boolean;
  overview: CashOverviewClient | null;
  busy: boolean;
  openSpend: () => void;
  openDeposit: () => void;
  createFromBank: (bankAccountId: string, ownerLabel: string | null) => void;
  openCreateForm: () => void;
  promote: (accountId: string) => void;
};

const CashKontoContext = createContext<CashKontoContextValue | null>(null);

function useBridgeCashKonto(): CashKontoContextValue | null {
  return useContext(CashKontoContext);
}

export function BridgeCashKontoScope({
  person,
  cashRow,
  hasPortemonnaieRow,
  children,
}: {
  person: string | null;
  cashRow: {
    actorUserId: string;
    walletsOnly: boolean;
    comingEnabled: boolean;
  } | null;
  hasPortemonnaieRow: boolean;
  children: ReactNode;
}) {
  if (!cashRow) return children;
  return (
    <BridgeCashKontoProvider
      person={person}
      actorUserId={cashRow.actorUserId}
      walletsOnly={cashRow.walletsOnly}
      comingEnabled={cashRow.comingEnabled}
      hasPortemonnaieRow={hasPortemonnaieRow}
    >
      {children}
    </BridgeCashKontoProvider>
  );
}

type BridgeCashKontoProviderProps = {
  person: string | null;
  actorUserId?: string;
  /** Portfolio focus: no setup line. An existing row still links to Bargeld. */
  walletsOnly?: boolean;
  comingEnabled?: boolean;
  /** Konten already lists a Portemonnaie, so the create line stays off. */
  hasPortemonnaieRow: boolean;
  children: ReactNode;
};

/**
 * One cash overview for the Konten Portemonnaie row. The leather card stays
 * off this chapter; Ausgabe and the rare lines live on the row.
 */
export function BridgeCashKontoProvider({
  person,
  actorUserId,
  walletsOnly = false,
  comingEnabled = false,
  hasPortemonnaieRow,
  children,
}: BridgeCashKontoProviderProps) {
  const t = useTranslations("cash");
  const portfolioBase = useBaseCurrency();
  const [overview, setOverview] = useState<CashOverviewClient | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [spendOpen, setSpendOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [created, setCreated] = useState<CashCreatedWallet | null>(null);
  const [accountFormOpen, setAccountFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(async () => {
    try {
      setOverview(await getCashOverviewClient(person));
    } catch {
      setOverview(null);
    }
  }, [person]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt re-runs the load.
  useEffect(() => {
    let alive = true;
    getCashOverviewClient(person)
      .then(async (loadedOverview) => {
        if (loadedOverview.open.length === 0) return loadedOverview;
        const { booked } = await autoBookCashClient().catch(() => ({
          booked: 0,
        }));
        return booked > 0 ? getCashOverviewClient(person) : loadedOverview;
      })
      .then((next) => {
        if (!alive) return;
        setOverview(next);
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        const e = error as { status?: number; code?: string } | null;
        console.warn("[bridge-cash-konto] state=error", {
          status: typeof e?.status === "number" ? e.status : null,
          code: typeof e?.code === "string" ? e.code : null,
        });
        setOverview(null);
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [person, attempt]);

  const wallets = overview?.wallets ?? [];
  const memberCount = cashMemberTotals(wallets).length;
  const personFilter = parseHouseholdPersonFilter(person);
  const faceMemberId =
    personFilter.kind === "person" ? personFilter.userId : null;
  const spendStand =
    actorUserId != null
      ? cashFaceBalance(cashFaceWallets(wallets, faceMemberId, actorUserId))
      : (overview?.total ?? 0);
  const showSpend =
    comingEnabled && loaded && wallets.length > 0 && spendStand > 0;

  const createFromBank = (bankAccountId: string, ownerLabel: string | null) => {
    if (busy) return;
    setBusy(true);
    void createCashWalletClient(
      {
        bankAccountId,
        walletName: t("wallet.defaultName", {
          ownerLabel: ownerLabel ?? "",
        }).trim(),
      },
      person,
    )
      .then(async (undo) => {
        setCreated({ accountId: null, undo });
        await reload();
      })
      .catch(() => toast.error(t("toast.createError")))
      .finally(() => setBusy(false));
  };

  const promote = (accountId: string) => {
    if (busy) return;
    setBusy(true);
    void promoteCashAccountClient(accountId, person)
      .then(async () => {
        setCreated({ accountId, undo: null });
        await reload();
      })
      .catch(() => toast.error(t("toast.createError")))
      .finally(() => setBusy(false));
  };

  const value: CashKontoContextValue = {
    ready: loaded && overview != null,
    cashHref: withHouseholdPersonQuery("/cash", person),
    person,
    comingEnabled,
    walletsOnly,
    memberCount,
    spendStand,
    showSpend,
    actorNegative: loaded && spendStand < 0,
    hasPortemonnaieRow,
    overview,
    busy,
    openSpend: () => setSpendOpen(true),
    openDeposit: () => setDepositOpen(true),
    createFromBank,
    openCreateForm: () => setAccountFormOpen(true),
    promote,
  };

  const openDepositItem = comingEnabled
    ? overview?.deposits?.open[0]
    : undefined;

  return (
    <CashKontoContext.Provider value={value}>
      {children}
      {comingEnabled && openDepositItem && overview ? (
        <CashDepositSheet
          open={depositOpen}
          onOpenChange={setDepositOpen}
          deposit={openDepositItem}
          wallets={overview.wallets}
          onSaved={reload}
        />
      ) : null}
      {spendOpen && overview ? (
        <CashSpendSheet
          key={faceMemberId ?? actorUserId ?? "spend"}
          stand={spendStand}
          person={person}
          recentCategories={overview.suggestions}
          onOpenChange={setSpendOpen}
          onSaved={() => {
            setAttempt((n) => n + 1);
            void reload();
          }}
        />
      ) : null}
      {created ? (
        <CashCreatedSheet
          created={created}
          actorUserId={faceMemberId ?? actorUserId}
          person={person}
          onOpenChange={(open) => {
            if (!open) setCreated(null);
          }}
          onChanged={reload}
        />
      ) : null}
      {accountFormOpen ? (
        <AccountFormSheet
          quietSuccess
          open
          mode="create"
          account={null}
          portfolioBase={portfolioBase}
          defaultAccountType="bank_cash"
          defaultName={t("wallet.defaultName", { ownerLabel: "" }).trim()}
          onOpenChange={setAccountFormOpen}
          onCreated={(account) => {
            setAccountFormOpen(false);
            promote(account.id);
          }}
          onUpdated={() => void reload()}
          onDeleted={() => void reload()}
        />
      ) : null}
    </CashKontoContext.Provider>
  );
}

/** The Portemonnaie line. The row opens Bargeld. Ausgabe sits on the subtitle. */
export function BridgeCashKontoRow({
  rowValue,
  minor = false,
  crossActive = false,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  children,
}: {
  rowValue: number;
  minor?: boolean;
  crossActive?: boolean;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  children: ReactNode;
}) {
  const ctx = useBridgeCashKonto();
  const t = useTranslations("cash");
  const { money } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const amountHiddenLabel = useAmountHiddenLabel();
  if (!ctx) {
    return (
      <li
        className="bridge-account-card__row"
        data-minor={minor ? "1" : undefined}
        data-cross-active={crossActive ? "1" : undefined}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        {children}
      </li>
    );
  }
  return (
    <li
      className="bridge-account-card__row bridge-account-card__row--cash"
      data-minor={minor ? "1" : undefined}
      data-cross-active={crossActive ? "1" : undefined}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <Link
        href={ctx.cashHref}
        className="bridge-account-card__cash-hit captain-focus-ring"
        aria-label={t("aria.card", {
          amount: amountsHidden ? amountHiddenLabel : money(rowValue),
        })}
        data-bridge-cash-row
      />
      <div className="bridge-account-card__cash-grid">{children}</div>
    </li>
  );
}

/** Subtitle under the Portemonnaie name: Ausgabe, your stand, or the minus hint. */
export function BridgeCashKontoMeta({ rowValue }: { rowValue: number }) {
  const ctx = useBridgeCashKonto();
  const t = useTranslations("cash");
  const { money } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  if (!ctx?.ready) return null;
  const differs = bridgeCashKontoStandsDiffer({
    memberCount: ctx.memberCount,
    rowValue,
    spendStand: ctx.spendStand,
  });
  if (!differs && !ctx.showSpend && !ctx.actorNegative) return null;
  const standText = money(ctx.spendStand);
  return (
    <span className="bridge-account-card__cash-meta">
      {differs ? (
        <span data-bridge-cash-stand>
          {t("card.yourStand")}{" "}
          {amountsHidden ? (
            <BridgePrivacyDots text={standText} />
          ) : (
            <FormattedAmount text={standText} />
          )}
        </span>
      ) : null}
      {differs && (ctx.showSpend || ctx.actorNegative) ? (
        <span aria-hidden>{" · "}</span>
      ) : null}
      {ctx.showSpend ? (
        <button
          type="button"
          className="bridge-account-card__cash-spend captain-focus-ring"
          data-bridge-cash-spend
          onClick={ctx.openSpend}
        >
          {t("actions.expense")}
        </button>
      ) : null}
      {ctx.actorNegative ? <span>{t("card.negativeHint")}</span> : null}
    </span>
  );
}

/**
 * Lines that used to live on the leather card: an open deposit, non-EUR tins,
 * and the create line when Konten has no Portemonnaie yet.
 */
export function BridgeCashKontoTail() {
  const ctx = useBridgeCashKonto();
  const t = useTranslations("cash");
  const { money, formatLocale } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  if (!ctx?.ready || !ctx.overview) return null;
  const overview = ctx.overview;
  const openDeposit = ctx.comingEnabled
    ? overview.deposits?.open[0]
    : undefined;
  const fxWallets = ctx.comingEnabled ? (overview.fxWallets ?? []) : [];
  const showCreate =
    !ctx.walletsOnly &&
    !ctx.hasPortemonnaieRow &&
    overview.wallets.length === 0;
  const offer = overview.setup[0];
  const depositOffer = ctx.comingEnabled
    ? overview.deposits?.noWalletOffer[0]
    : undefined;

  return (
    <>
      {openDeposit ? (
        <button
          type="button"
          className="bridge-cash-deposit captain-focus-ring"
          data-cash-deposit-open
          onClick={ctx.openDeposit}
        >
          <span className="bridge-cash-deposit__copy">
            <span className="bridge-cash-deposit__title">
              {amountsHidden ? (
                <BridgePrivacyDots text={money(openDeposit.amount)} />
              ) : (
                <FormattedNumericText text={money(openDeposit.amount)} />
              )}
            </span>
            <span className="captain-type-meta text-muted-foreground">
              <FormattedNumericText
                text={t("deposit.openRow", {
                  date: formatCashCardFullDate(openDeposit.date, formatLocale),
                })}
              />
            </span>
          </span>
          <span className="bridge-cash-deposit__action">
            {overview.wallets.length > 1
              ? t("deposit.pickWallet")
              : t("card.assign")}
          </span>
        </button>
      ) : null}
      {fxWallets.length > 0 ? (
        <ul className="bridge-cash-fx" data-cash-fx>
          {fxWallets.map((fx) => {
            const balance = new Intl.NumberFormat(formatLocale, {
              style: "currency",
              currency: fx.currency,
            }).format(fx.balance);
            return (
              <li key={fx.id} className="bridge-cash-fx__row">
                <span className="bridge-cash-fx__name">{fx.name}</span>
                <span className="bridge-cash-fx__amount">
                  {amountsHidden ? (
                    <BridgePrivacyDots text={balance} />
                  ) : (
                    <FormattedNumericText text={balance} />
                  )}
                </span>
              </li>
            );
          })}
          <li className="captain-type-meta text-muted-foreground">
            {t("card.fxOnlyEur")}
          </li>
        </ul>
      ) : null}
      {showCreate && offer ? (
        <CreateRow
          title={t("card.createWallet")}
          hint={
            offer.count === 1
              ? t("empty.foundOne", { count: offer.count })
              : t("empty.foundOther", { count: offer.count })
          }
          disabled={ctx.busy}
          onClick={() =>
            ctx.createFromBank(offer.bankAccountId, offer.ownerLabel)
          }
        />
      ) : null}
      {showCreate && !offer && depositOffer ? (
        <CreateRow
          title={t("card.createWallet")}
          hint={t("deposit.noWalletOffer", {
            amount: money(depositOffer.amount),
          })}
          disabled={ctx.busy}
          onClick={() => ctx.createFromBank(depositOffer.bankAccountId, null)}
        />
      ) : null}
      {showCreate && !offer && !depositOffer ? (
        <>
          <CreateRow
            title={t("card.createWallet")}
            hint={t("card.emptyText")}
            disabled={ctx.busy}
            onClick={ctx.openCreateForm}
          />
          {overview.promotable.map((account) => (
            <CreateRow
              key={account.id}
              title={`${t("empty.importExisting")} · ${account.name}`}
              disabled={ctx.busy}
              onClick={() => ctx.promote(account.id)}
            />
          ))}
        </>
      ) : null}
    </>
  );
}

function CreateRow({
  title,
  hint,
  disabled,
  onClick,
}: {
  title: string;
  hint?: string;
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useTranslations("cash");
  return (
    <div className="bridge-account-card__row bridge-account-card__row--loan">
      <button
        type="button"
        className="bridge-account-card__loan-tip captain-focus-ring"
        data-bridge-cash-create=""
        disabled={disabled}
        onClick={onClick}
      >
        <AccountTypeMark type="bank_cash" cashOnHand label={t("walletLabel")} />
        <span className="bridge-account-card__identity">
          <span className="bridge-account-card__name">{title}</span>
          {hint ? (
            <span className="bridge-account-card__cash-meta">{hint}</span>
          ) : null}
        </span>
      </button>
    </div>
  );
}
