"use client";

import { Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { AccountFormSheet } from "@/components/captain/accounts/account-form-sheet";
import { BridgeCashCardMenu } from "@/components/captain/bridge/bridge-cash-card-menu";
import { BridgeCashRecent } from "@/components/captain/bridge/bridge-cash-recent";
import { BridgeCashWalletMini } from "@/components/captain/bridge/bridge-cash-wallet-mini";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import {
  CashCreatedSheet,
  type CashCreatedWallet,
} from "@/components/captain/cash/cash-created-sheet";
import { CashDepositSheet } from "@/components/captain/cash/cash-deposit-sheet";
import { CashExpenseSheet } from "@/components/captain/cash/cash-expense-sheet";
import { CashSpendSheet } from "@/components/captain/cash/cash-spend-sheet";
import { CashLegacyCopy } from "@/components/captain/cash/legacy/cash-legacy-copy";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useBridgeCashCardHidden } from "@/hooks/use-bridge-cash-card-hidden";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useAmountHiddenLabel } from "@/hooks/use-uebersicht-copy";
import {
  bridgeCashCardIsLine,
  bridgeCashCardState,
  formatCashCardDay,
  formatCashCardFullDate,
} from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import {
  cashFaceBalance,
  cashFaceWallets,
  cashMemberTotals,
} from "@/lib/captain/budget/budget-cash-members-shared";
import {
  autoBookCashClient,
  type CashOverviewClient,
  createCashWalletClient,
  dismissCashExplainerClient,
  getCashOverviewClient,
  promoteCashAccountClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  parseHouseholdPersonFilter,
  withHouseholdPersonQuery,
} from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";

type BridgeCashCardProps = {
  person: string | null;
  /** Signed-in user. Ausgabe spends this person's tin unless ?person= is set. */
  actorUserId?: string;
  /** Portfolio focus: show existing wallets only, no setup or empty CTA. */
  walletsOnly?: boolean;
  /** Ausgabe, deposit offers, and Gruppen. Captain pages pass true. */
  comingEnabled?: boolean;
  /** More than six Konten rows: full-width row. */
  fullRow?: boolean;
};

/**
 * Whether the loaded overview renders a card. Wallets always show (balance
 * rows). Outside walletsOnly the card always renders: setup offer, open
 * slips, or the "empty" variant with the create-wallet CTA.
 */
export function bridgeCashCardVisible(
  overview: CashOverviewClient | null,
  walletsOnly = false,
): boolean {
  if (!overview) return false;
  if (overview.wallets.length > 0) return true;
  return !walletsOnly;
}

export type BridgeCashCardVariant = "empty" | "offer" | "open" | "wallets";

/** Open split first, then unlinked ATM slips (offer), wallets, empty. */
export function bridgeCashCardVariant(
  overview: CashOverviewClient,
): BridgeCashCardVariant {
  if (overview.open.length > 0) return "open";
  if (overview.setup.length > 0) return "offer";
  if (overview.wallets.length > 0) return "wallets";
  return "empty";
}

/** "12.10." style day + month for an ISO date, timezone-free. */
export function formatCashDayMonth(iso: string, formatLocale: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat(formatLocale, {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Übersicht Bargeld: directly after Konten. Never repeats the Konten total. */
export function BridgeCashCard(props: BridgeCashCardProps) {
  // Flag off: the card reads the cash copy exactly as on main.
  if (!props.comingEnabled) {
    return (
      <CashLegacyCopy>
        <BridgeCashCardBody {...props} />
      </CashLegacyCopy>
    );
  }
  return <BridgeCashCardUnlessHidden {...props} />;
}

/** "Hide for now" (this device): no card, and nothing loaded for it. */
function BridgeCashCardUnlessHidden(props: BridgeCashCardProps) {
  const [hidden] = useBridgeCashCardHidden();
  if (hidden) return <span hidden data-bridge-cash-state="hidden" />;
  return <BridgeCashCardBody {...props} />;
}

function BridgeCashCardBody({
  person,
  actorUserId,
  walletsOnly = false,
  comingEnabled = false,
  fullRow = false,
}: BridgeCashCardProps) {
  const t = useTranslations("cash");
  const { money, formatLocale } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const amountHiddenLabel = useAmountHiddenLabel();
  const [overview, setOverview] = useState<CashOverviewClient | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [spendOpen, setSpendOpen] = useState(false);
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<CashCreatedWallet | null>(null);
  const [accountFormOpen, setAccountFormOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const portfolioBase = useBaseCurrency();
  const cashHref = withHouseholdPersonQuery("/cash", person);

  const reload = useCallback(async () => {
    try {
      setOverview(await getCashOverviewClient(person));
    } catch {
      setOverview(null);
    }
  }, [person]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt re-runs the load (retry).
  useEffect(() => {
    let alive = true;
    getCashOverviewClient(person)
      .then(async (loadedOverview) => {
        const next = loadedOverview;
        // A Portemonnaie is created only when the captain asks, or when they
        // promote a Bargeld account. Opening the card does not create one.
        // Auto-category ON books new withdrawals first (server no-op if OFF).
        if (next.open.length === 0) return next;
        const { booked } = await autoBookCashClient().catch(() => ({
          booked: 0,
        }));
        return booked > 0 ? getCashOverviewClient(person) : next;
      })
      .then((next) => {
        if (!alive) return;
        setOverview(next);
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        // State + code only: never the body, payee names or amounts.
        const e = error as { status?: number; code?: string } | null;
        console.warn("[bridge-cash] state=error", {
          status: typeof e?.status === "number" ? e.status : null,
          code: typeof e?.code === "string" ? e.code : null,
        });
        setOverview(null);
        setLoadError(true);
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [person, attempt]);

  const retry = () => {
    setLoadError(false);
    setLoaded(false);
    setAttempt((n) => n + 1);
  };

  const state = bridgeCashCardState({
    loaded,
    error: loadError,
    overview,
    comingEnabled,
  });
  if (walletsOnly && (state === "loading" || state === "error")) return null;
  if (overview && !bridgeCashCardVisible(overview, walletsOnly)) {
    return <span hidden data-bridge-cash-state="hidden" />;
  }

  const offer = overview?.setup[0];
  const noWallet = (overview?.wallets.length ?? 0) === 0 && !offer;

  // S4 D2 (flag on): a Giro deposit found without a wallet gets the same
  // setup offer as a withdrawal (deposit.noWalletOffer + card.createWallet).
  const depositOffer = comingEnabled
    ? overview?.deposits?.noWalletOffer[0]
    : undefined;

  const createWallet = async (
    target:
      | { bankAccountId: string; ownerLabel: string | null }
      | undefined = offer,
  ) => {
    if (!target || busy) return;
    setBusy(true);
    try {
      const undo = await createCashWalletClient(
        {
          bankAccountId: target.bankAccountId,
          walletName: t("wallet.defaultName", {
            ownerLabel: target.ownerLabel ?? "",
          }).trim(),
        },
        person,
      );
      setCreated({ accountId: null, undo });
      await reload();
    } catch {
      toast.error(t("toast.createError"));
    } finally {
      setBusy(false);
    }
  };

  const promoteExisting = (accountId: string) => {
    setBusy(true);
    void promoteCashAccountClient(accountId, person)
      .then(async () => {
        setCreated({ accountId, undo: null });
        await reload();
      })
      .catch(() => toast.error(t("toast.createError")))
      .finally(() => setBusy(false));
  };

  const wallets = overview?.wallets ?? [];
  const memberCards = cashMemberTotals(wallets);
  const openCount = overview?.open.length ?? 0;
  const firstOpen = overview?.open[0];
  const tappable = wallets.length > 0;
  const total = overview?.total ?? 0;
  const personFilter = parseHouseholdPersonFilter(person);
  const faceMemberId =
    personFilter.kind === "person" ? personFilter.userId : null;
  // me / all: the signed-in tin. A partner face only when ?person= is that member.
  const ownFaceWallets =
    actorUserId != null
      ? cashFaceWallets(wallets, faceMemberId, actorUserId)
      : wallets;
  const primaryWallet = ownFaceWallets[0] ?? null;
  const spendStand =
    actorUserId != null ? cashFaceBalance(ownFaceWallets) : total;
  const showSpend =
    comingEnabled && tappable && spendStand > 0 && state !== "loading";
  const canPickPrimaryWallet =
    actorUserId != null || faceMemberId != null || memberCards.length <= 1;
  const showQuickAdd =
    comingEnabled &&
    tappable &&
    !showSpend &&
    canPickPrimaryWallet &&
    primaryWallet != null &&
    state !== "loading";
  // App-standard money ("−35,00 €", U+2212 + word joiner): same as Konten.
  const signed = (value: number) => money(value);
  const shownMoney = (text: string) =>
    amountsHidden ? <BridgePrivacyDots text={text} /> : text;
  const meta = (text: ReactNode) => (
    <p className="captain-type-meta mt-0.5 text-muted-foreground">{text}</p>
  );
  const main = (text: ReactNode) => (
    <p className="text-sm font-medium text-foreground">{text}</p>
  );
  // Object fields, not `let`. A `let` named face is read by the dev JSX
  // transform while that binding is still initializing (Turbopack TDZ).
  const parts: { walletFace: ReactNode; walletBody: ReactNode } = {
    walletFace: null,
    walletBody: null,
  };
  if (state === "loading") {
    parts.walletFace = <BridgeCashWalletMini variant="skeleton" />;
    parts.walletBody = (
      <div className="flex flex-col gap-2" aria-hidden>
        <div className="bridge-cash-skel w-[70%]" />
        <div className="bridge-cash-skel h-3 w-[90%]" />
        <div className="bridge-cash-skel mt-1 h-9 w-24" />
      </div>
    );
  } else if (state === "error") {
    parts.walletBody = (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">
          {t("errors.loadFailed")}
        </p>
        <Button
          size="sm"
          variant="outline"
          className="min-h-11 sm:min-h-10"
          onClick={retry}
        >
          {t("actions.retry")}
        </Button>
      </div>
    );
  } else if (state === "empty" && depositOffer) {
    parts.walletFace = <BridgeCashWalletMini variant="empty" />;
    parts.walletBody = (
      <div className="flex flex-col items-start" data-cash-deposit-offer>
        <p className="text-sm text-muted-foreground">
          {t("deposit.noWalletOffer", { amount: money(depositOffer.amount) })}
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-2 min-h-11 sm:min-h-10"
          onClick={() =>
            void createWallet({
              bankAccountId: depositOffer.bankAccountId,
              ownerLabel: null,
            })
          }
          disabled={busy}
        >
          {t("card.createWallet")}
        </Button>
      </div>
    );
  } else if (state === "empty") {
    parts.walletFace = <BridgeCashWalletMini variant="empty" />;
    parts.walletBody = (
      <div className="flex flex-col items-start">
        <p className="text-sm text-muted-foreground">{t("card.emptyText")}</p>
        <Button
          size="sm"
          variant="outline"
          className="mt-2 min-h-11 sm:min-h-10"
          onClick={() => setAccountFormOpen(true)}
        >
          {t("card.createWallet")}
        </Button>
        {overview?.promotable?.map((account) => (
          <Button
            key={account.id}
            size="sm"
            variant="outline"
            className="mt-2 min-h-11 sm:min-h-10"
            disabled={busy}
            onClick={() => promoteExisting(account.id)}
          >
            {t("empty.importExisting")} · {account.name}
          </Button>
        ))}
      </div>
    );
  } else if (state === "offer" && offer) {
    parts.walletFace = <BridgeCashWalletMini variant="empty" />;
    parts.walletBody = (
      <div className="flex flex-col items-start">
        <p className="text-sm text-muted-foreground">
          {offer.count === 1
            ? t("empty.foundOne", { count: offer.count })
            : t("empty.foundOther", { count: offer.count })}
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-2 min-h-11 sm:min-h-10"
          onClick={() => void createWallet()}
          disabled={busy}
        >
          {t("empty.create")}
        </Button>
      </div>
    );
  } else {
    parts.walletFace = (
      <div className="bridge-cash-faces flex flex-col gap-2">
        {memberCards.map((member) => {
          return (
            <BridgeCashWalletMini
              key={member.userId}
              label={
                memberCards.length > 1 && member.label
                  ? t("card.ownerWallet", { name: member.label })
                  : undefined
              }
              amount={signed(member.total)}
              amountsHidden={amountsHidden}
              negative={member.total < 0}
            />
          );
        })}
      </div>
    );
    if (
      (state === "first" || state === "open1") &&
      firstOpen &&
      !comingEnabled
    ) {
      const explainer =
        state === "first" ? (
          <div className="flex items-start gap-1">
            {meta(
              t("card.firstExplainer", {
                date: formatCashCardFullDate(firstOpen.date, formatLocale),
              }),
            )}
            <button
              type="button"
              data-cash-dismiss-explainer
              aria-label={t("aria.dismissExplainer")}
              className="min-h-11 min-w-11 text-muted-foreground sm:min-h-6 sm:min-w-6"
              onClick={() => {
                const walletId = overview?.wallets[0]?.id;
                if (!walletId) return;
                void dismissCashExplainerClient(walletId)
                  .then(reload)
                  .catch(() => undefined);
              }}
            >
              <span aria-hidden>×</span>
            </button>
          </div>
        ) : null;
      parts.walletBody = (
        <div className="flex flex-col items-start gap-1.5">
          {explainer}
          {main(
            shownMoney(
              t("card.openOne", {
                amount: money(firstOpen.amount),
                date: formatCashCardDay(firstOpen.date, formatLocale),
              }),
            ),
          )}
        </div>
      );
    } else if (state === "openN" && !comingEnabled) {
      parts.walletBody = (
        <div className="flex flex-col items-start">
          {main(
            shownMoney(
              t("card.openMany", {
                count: openCount,
                amount: money(overview?.openTotal ?? 0),
              }),
            ),
          )}
          <Link href={cashHref} className="bridge-cash-note captain-focus-ring">
            {t("actions.view")}
          </Link>
        </div>
      );
    } else if (state === "negative") {
      parts.walletBody = main(t("card.negativeHint"));
    } else {
      parts.walletBody = null;
    }
  }

  const walletFace = parts.walletFace;
  const walletBody = parts.walletBody;

  const openDeposit = comingEnabled ? overview?.deposits?.open[0] : undefined;
  const fxWallets = comingEnabled ? (overview?.fxWallets ?? []) : [];
  const showAside = Boolean(
    walletBody ||
      (comingEnabled &&
        new Set((overview?.wallets ?? []).map((wallet) => wallet.userId)).size >
          1),
  );

  const createdSheet = created ? (
    <CashCreatedSheet
      created={created}
      actorUserId={faceMemberId ?? actorUserId}
      person={person}
      onOpenChange={(open) => {
        if (!open) setCreated(null);
      }}
      onChanged={reload}
    />
  ) : null;
  const accountForm = accountFormOpen ? (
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
        promoteExisting(account.id);
      }}
      onUpdated={() => void reload()}
      onDeleted={() => void reload()}
    />
  ) : (
    createdSheet
  );

  if (comingEnabled && bridgeCashCardIsLine({ state, overview })) {
    const setup =
      depositOffer && !tappable
        ? {
            text: t("deposit.noWalletOffer", {
              amount: money(depositOffer.amount),
            }),
            onCreate: () =>
              void createWallet({
                bankAccountId: depositOffer.bankAccountId,
                ownerLabel: null,
              }),
          }
        : offer && !tappable
          ? {
              text:
                offer.count === 1
                  ? t("empty.foundOne", { count: offer.count })
                  : t("empty.foundOther", { count: offer.count }),
              onCreate: () => void createWallet(),
            }
          : {
              text: t("card.emptyText"),
              onCreate: () => setAccountFormOpen(true),
            };
    return (
      <section
        className="bridge-cash-line"
        aria-labelledby="bridge-cash-heading"
        aria-busy={state === "loading" || undefined}
        data-bridge-cash={tappable ? "wallets" : "empty"}
        data-bridge-cash-state={state}
        data-bridge-cash-layout="line"
      >
        <Wallet className="bridge-cash-line__icon" aria-hidden />
        <h2 id="bridge-cash-heading" className="bridge-cash-line__title">
          {t("walletLabel")}
        </h2>
        {state === "loading" ? (
          <span className="bridge-cash-skel h-3 w-24" aria-hidden />
        ) : (
          <>
            <p className="bridge-cash-line__text">
              {tappable ? (
                amountsHidden ? (
                  <BridgePrivacyDots text={signed(total)} />
                ) : (
                  <FormattedAmount text={signed(total)} zero="figure" />
                )
              ) : (
                setup.text
              )}
            </p>
            <span className="bridge-cash-line__actions">
              {tappable ? (
                <Link
                  href={cashHref}
                  className="bridge-cash-line__link captain-touch captain-focus-ring"
                  aria-label={t("aria.card", {
                    amount: amountsHidden ? amountHiddenLabel : signed(total),
                  })}
                  data-bridge-cash-view-all
                >
                  {t("viewAll")}
                </Link>
              ) : (
                <button
                  type="button"
                  className="bridge-cash-line__link captain-touch captain-focus-ring"
                  disabled={busy}
                  onClick={setup.onCreate}
                  data-bridge-cash-create-wallet
                >
                  {t("card.createWallet")}
                </button>
              )}
              <BridgeCashCardMenu
                existing={tappable ? [] : overview?.promotable}
                busy={busy}
                onUseExisting={promoteExisting}
              />
            </span>
          </>
        )}
        {accountForm}
      </section>
    );
  }

  return (
    <section
      className={cn(
        "bridge-panel bridge-cash-card",
        fullRow ? "bridge-cash-card--fullrow" : "flex flex-col gap-2",
      )}
      aria-labelledby="bridge-cash-heading"
      aria-busy={state === "loading" || undefined}
      data-bridge-cash={wallets.length === 0 ? "empty" : "wallets"}
      data-bridge-cash-state={state}
      data-bridge-cash-create={noWallet ? "account" : undefined}
    >
      <header className="bridge-account-card__head flex items-center justify-between gap-3">
        <h2 id="bridge-cash-heading" className="bridge-account-card__title">
          {t("walletLabel")}
        </h2>
        <span className="bridge-cash-card__head-actions">
          {tappable ? (
            <Link
              href={cashHref}
              className="bridge-account-card__all captain-focus-ring"
              aria-label={
                comingEnabled && total < 0
                  ? t("aria.negative", {
                      amount: amountsHidden ? amountHiddenLabel : signed(total),
                    })
                  : t("aria.card", {
                      amount: amountsHidden ? amountHiddenLabel : signed(total),
                    })
              }
              data-bridge-cash-view-all
            >
              {t("viewAll")}
            </Link>
          ) : null}
          {comingEnabled ? (
            <BridgeCashCardMenu busy={busy} onUseExisting={promoteExisting} />
          ) : null}
        </span>
      </header>
      <div className="bridge-cash-wallet-row">
        {walletFace}
        {showAside ? (
          <div className="min-w-0 flex-1 pr-1">
            {walletBody}
            {comingEnabled &&
            new Set((overview?.wallets ?? []).map((w) => w.userId)).size > 1 ? (
              // S4 card "partner" (item 9): each member only gets their own slips.
              <p
                className="mt-1 text-xs text-muted-foreground"
                data-cash-partner
              >
                {t("partner.ownOnly")}
              </p>
            ) : null}
          </div>
        ) : null}
        {showSpend ? (
          <button
            type="button"
            className="bridge-cash-quick-add captain-focus-ring"
            disabled={busy}
            onClick={() => setSpendOpen(true)}
            data-bridge-cash-spend
          >
            <Plus className="size-3.5 shrink-0" aria-hidden />
            <span>{t("card.addExpense")}</span>
          </button>
        ) : showQuickAdd ? (
          <button
            type="button"
            className="bridge-cash-quick-add captain-focus-ring"
            disabled={busy}
            onClick={() => setQuickExpenseOpen(true)}
            data-bridge-cash-quick-add
          >
            <Plus className="size-3.5 shrink-0" aria-hidden />
            <span>{t("card.addExpense")}</span>
          </button>
        ) : null}
      </div>
      {openDeposit ? (
        <button
          type="button"
          className="bridge-cash-deposit captain-focus-ring"
          data-cash-deposit-open
          onClick={() => setDepositOpen(true)}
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
            {overview && overview.wallets.length > 1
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
              <li
                key={fx.id}
                aria-label={t("aria.fxWallet", { currency: fx.currency })}
                className="bridge-cash-fx__row"
              >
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

      {comingEnabled && overview?.recentSpends?.length ? (
        <BridgeCashRecent
          spends={overview.recentSpends}
          person={person}
          amountsHidden={amountsHidden}
        />
      ) : null}

      {comingEnabled && overview?.deposits?.open[0] ? (
        <CashDepositSheet
          open={depositOpen}
          onOpenChange={setDepositOpen}
          deposit={overview.deposits.open[0]}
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
          onSaved={reload}
        />
      ) : null}
      {quickExpenseOpen && overview && primaryWallet ? (
        <CashExpenseSheet
          key={primaryWallet.id}
          mode={{ kind: "create", flow: "expense" }}
          walletAccountId={primaryWallet.id}
          person={person}
          recentCategories={overview.suggestions}
          onOpenChange={setQuickExpenseOpen}
          onSaved={reload}
        />
      ) : null}

      {accountForm}
    </section>
  );
}
