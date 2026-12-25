"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";
import {
  type AccountCompositionValues,
  type AccountTreasuryRowInput,
  buildAccountTreasuryBreakdown,
  formatAccountCompositionLine,
} from "@/hooks/accounts-treasury-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  accountFormTypePickerExtraKey,
  accountFormTypePickerKey,
  illiquidFormTypePickerKey,
} from "@/lib/captain/accounts/account-form-type-picker-shared";
import {
  type AccountHubNavActionId,
  accountHubActivityStatsAriaKey,
  accountHubHoldingsLabelKey,
  accountHubLogbookEventsHintKey,
  accountHubValueLabelKey,
} from "@/lib/captain/accounts/account-hub-actions-shared";
import { accountRowKindLabel } from "@/lib/captain/accounts/account-row-kind-label-shared";
import type { AccountsNetWorthGroup } from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import {
  ACCOUNT_TYPE_VALUES,
  accountTypeListMessageKey,
  accountTypeMessageKey,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { parseBtcWalletChain } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  formatLandAreaAmount,
  type IlliquidPhysicalMeta,
  isLandSite,
  isMiscItem,
  valuablePreciousMetalWhisperKeys,
} from "@/lib/captain/accounts/illiquid-shared";
import {
  isBtcAccountType,
  isBtcWalletAccountType,
  isCashAccountType,
  primaryLogbookActionForAccount,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import { formatMessage } from "@/lib/i18n/message-format";

export function useAccountsCopy() {
  const { money } = useFormatBaseMoney();
  const locale = useLocale();
  const t = useTranslations("accounts");

  const accountTypeLabel = useCallback(
    (type: string) => {
      const key = accountTypeMessageKey(type);
      return key ? t(key) : type.replace(/_/g, " ");
    },
    [t],
  );

  const accountTypeListLabel = useCallback(
    (type: string) => {
      const key = accountTypeListMessageKey(type);
      return key ? t(key) : accountTypeLabel(type);
    },
    [accountTypeLabel, t],
  );

  const accountTypeOptions = useMemo(
    () =>
      ACCOUNT_TYPE_VALUES.map((value) => ({
        value,
        label: accountTypeLabel(value),
      })),
    [accountTypeLabel],
  );

  const formatAccountComposition = useCallback(
    (row: AccountCompositionValues) =>
      formatAccountCompositionLine(row, t, money),
    [money, t],
  );

  const buildAccountTreasuryRows = useCallback(
    (input: AccountTreasuryRowInput) => buildAccountTreasuryBreakdown(input, t),
    [t],
  );

  const treasuryMeterAria = useCallback(
    (label: string, pct: number) =>
      formatMessage(t.raw("treasury.meterAria"), {
        label,
        pct: pct.toFixed(1),
      }),
    [t],
  );

  const primaryLogbookAction = useCallback(
    (account: {
      id: string;
      accountType: string;
      positionCount?: number;
      nativeCurrency?: string | null;
      hasBtcWatchConnection?: boolean | null;
      connectionStatus?: string | null;
      hasBankLink?: boolean;
      hasEtoroConnect?: boolean;
    }): {
      href: string;
      label: string;
      transactionType: TransactionType;
    } | null => {
      const action = primaryLogbookActionForAccount(account);
      if (!action) return null;
      // href/symbol come from the pure helper (incl. multi-fiat cash); label is an i18n key.
      const { labelKey, ...rest } = action;
      return { ...rest, label: t(`detail.primaryActions.${labelKey}`) };
    },
    [t],
  );

  const emptyHintForAccount = useCallback(
    (
      accountType: string,
      options?: {
        hasBtcWatchConnection?: boolean | null;
      },
    ) => {
      if (isCashAccountType(accountType)) return t("detail.emptyHints.cash");
      if (accountType === "loan") return t("detail.emptyHints.loan");
      if (accountType === "membership")
        return t("detail.emptyHints.membership");
      if (accountType === "other") return t("detail.emptyHints.other");
      if (accountType === "bank_portfolio") return t("detail.emptyHints.depot");
      if (isBtcWalletAccountType(accountType)) {
        if (options?.hasBtcWatchConnection === true) {
          return t("detail.emptyHints.btcWalletWatch");
        }
        return t("detail.emptyHints.btcWallet");
      }
      if (isBtcAccountType(accountType)) return t("detail.emptyHints.btc");
      return t("detail.emptyHints.default");
    },
    [t],
  );

  const logbookEventsHintForAccount = useCallback(
    (accountType: string) => {
      const key = accountHubLogbookEventsHintKey(accountType);
      return t(`detail.logbookEventsHints.${key}`);
    },
    [t],
  );

  const navActionLabel = useCallback(
    (id: AccountHubNavActionId) => {
      switch (id) {
        case "add_booking":
          return t("detail.addBooking");
        case "enter_statement":
          return t("detail.enterStatement");
        case "record_withdrawal":
          return t("detail.recordWithdrawal");
        case "view_cash_in_fleet":
          return t("detail.viewCashBalance");
        case "view_btc_holdings":
          return t("detail.viewBtcHoldings");
        case "view_xbt_holdings":
          return t("detail.viewXbtHoldings");
        case "view_fleet_positions":
          return t("detail.viewFleetPositions");
        case "view_actuals":
          return t("detail.viewActuals");
        case "view_logbook":
          return t("detail.viewLogbook");
      }
    },
    [t],
  );

  const holdingsLabelForAccount = useCallback(
    (accountType: string) => {
      const key = accountHubHoldingsLabelKey(accountType);
      return t(`detail.holdingsLabels.${key}`);
    },
    [t],
  );

  const activityStatsAriaForAccount = useCallback(
    (accountType: string) => {
      const key = accountHubActivityStatsAriaKey(accountType);
      return t(`detail.activityStatsAria.${key}`);
    },
    [t],
  );

  const valueLabelForAccount = useCallback(
    (accountType: string) => {
      const key = accountHubValueLabelKey(accountType);
      return t(`detail.valueLabels.${key}`);
    },
    [t],
  );

  const accountRowTypeLabel = useCallback(
    (row: {
      accountType: string;
      network?: string | null;
      aisRemoteKind?: string | null;
      isPortemonnaie?: boolean | null;
      statementBook?: boolean | null;
    }) => {
      if (row.accountType === "btc_wallet") {
        return parseBtcWalletChain(row.network) === "xbt"
          ? t("table.xbtWallet")
          : t("table.btcWallet");
      }
      if (row.accountType === "bank_portfolio" && row.statementBook) {
        return t("table.statementBook");
      }
      const kind = accountRowKindLabel(row);
      if (kind === "portemonnaie") return t("table.fiatWallet");
      if (kind === "savings") return t("table.productSavings");
      if (kind === "bausparen") return t("table.productBausparen");
      return accountTypeListLabel(row.accountType);
    },
    [accountTypeListLabel, t],
  );

  return useMemo(
    () => ({
      pickerLabel: t("picker.label"),
      accountTypeLabel,
      accountTypeListLabel,
      accountRowTypeLabel,
      illiquid: {
        moduleOffBanner: t("illiquid.moduleOffBanner"),
        moduleOffAction: t("illiquid.moduleOffAction"),
        afterLoan: (amount: string) =>
          formatMessage(t.raw("illiquid.afterLoan"), { amount }),
        remainingUnknown: t("illiquid.remainingUnknown"),
        fxMissing: t("illiquid.fxMissing"),
        emptyTitle: t("illiquid.emptyTitle"),
        emptyDescription: t("illiquid.emptyDescription"),
        help: t("illiquid.help"),
        helpAria: t("illiquid.helpAria"),
        addCta: t("illiquid.addCta"),
        formEyebrow: t("illiquid.formEyebrow"),
        formTitle: t("illiquid.formTitle"),
        formDescription: t("illiquid.formDescription"),
        name: t("illiquid.name"),
        namePlaceholder: t("illiquid.namePlaceholder"),
        namePlaceholderFor: (type: string) => {
          const key = illiquidFormTypePickerKey(type);
          return key
            ? t(`illiquid.typePicker.placeholders.${key}`)
            : t("illiquid.namePlaceholder");
        },
        typeLine: (type: string) => {
          const key = illiquidFormTypePickerKey(type);
          return key ? t(`illiquid.typePicker.lines.${key}`) : "";
        },
        pickLabel: (pick: string) =>
          pick === "land"
            ? t("illiquid.typePicker.names.land")
            : pick === "misc"
              ? t("illiquid.typePicker.names.misc")
              : accountTypeListLabel(pick),
        nativeCurrency: t("illiquid.nativeCurrency"),
        nativeCurrencyHint: t("illiquid.nativeCurrencyHint"),
        eyebrowEdit: t("illiquid.eyebrowEdit"),
        moreDetails: t("illiquid.moreDetails"),
        includeHint: t("illiquid.includeHint"),
        deleteCta: t("illiquid.deleteCta"),
        tableName: t("illiquid.tableName"),
        listAria: t("illiquid.listAria"),
        ownerGroupCount: (count: number) =>
          t("illiquid.ownerGroupCount", { count }),
        toastAdded: t("illiquid.toastAdded"),
        toastUpdated: t("illiquid.toastUpdated"),
        toastRemoved: t("illiquid.toastRemoved"),
        toastInvalidName: t("illiquid.toastInvalidName"),
        toastCouldNotAdd: t("illiquid.toastCouldNotAdd"),
        toastCouldNotSave: t("illiquid.toastCouldNotSave"),
        toastCouldNotDelete: t("illiquid.toastCouldNotDelete"),
        livingSpaceM2: t("illiquid.livingSpaceM2"),
        yearBuilt: t("illiquid.yearBuilt"),
        mileageKm: t("illiquid.mileageKm"),
        metal: t("illiquid.metal"),
        metalNone: t("illiquid.metalNone"),
        form: t("illiquid.form"),
        formNone: t("illiquid.formNone"),
        weightGrams: t("illiquid.weightGrams"),
        fineness: t("illiquid.fineness"),
        factsHint: t("illiquid.factsHint"),
        landUse: t("illiquid.landUse"),
        landUseNone: t("illiquid.landUseNone"),
        landArea: t("illiquid.landArea"),
        landFactsHint: t("illiquid.landFactsHint"),
        miscKind: t("illiquid.miscKind"),
        miscKindNone: t("illiquid.miscKindNone"),
        miscFactsHint: t("illiquid.miscFactsHint"),
        miscKindLabel: (kind: string) =>
          kind === "art" ||
          kind === "jewelry" ||
          kind === "machinery" ||
          kind === "other"
            ? t(`illiquid.miscKinds.${kind}`)
            : kind,
        landUseLabel: (use: string) => {
          const labels: Record<string, string> = {
            arable: t("illiquid.landUses.arable"),
            grass: t("illiquid.landUses.grass"),
            forest: t("illiquid.landUses.forest"),
            building_plot: t("illiquid.landUses.building_plot"),
            other: t("illiquid.landUses.other"),
          };
          return labels[use] ?? use;
        },
        metalLabel: (metal: string) => {
          const labels: Record<string, string> = {
            gold: t("illiquid.metals.gold"),
            silver: t("illiquid.metals.silver"),
            platinum: t("illiquid.metals.platinum"),
            palladium: t("illiquid.metals.palladium"),
            other: t("illiquid.metals.other"),
          };
          return labels[metal] ?? metal;
        },
        formLabel: (form: string) => {
          const labels: Record<string, string> = {
            physical_coin: t("illiquid.forms.physical_coin"),
            physical_bar: t("illiquid.forms.physical_bar"),
            other: t("illiquid.forms.other"),
          };
          return labels[form] ?? form;
        },
        valuableWhisper: (meta: IlliquidPhysicalMeta | null | undefined) => {
          const keys = valuablePreciousMetalWhisperKeys(meta);
          if (!keys) return null;
          const parts: string[] = [];
          if (keys.metal) {
            const labels: Record<string, string> = {
              gold: t("illiquid.metals.gold"),
              silver: t("illiquid.metals.silver"),
              platinum: t("illiquid.metals.platinum"),
              palladium: t("illiquid.metals.palladium"),
              other: t("illiquid.metals.other"),
            };
            parts.push(labels[keys.metal] ?? keys.metal);
          }
          if (keys.form) {
            const labels: Record<string, string> = {
              physical_coin: t("illiquid.forms.physical_coin"),
              physical_bar: t("illiquid.forms.physical_bar"),
              other: t("illiquid.forms.other"),
            };
            parts.push(labels[keys.form] ?? keys.form);
          }
          return parts.length > 0 ? parts.join(" · ") : null;
        },
        rowKindLine: (
          accountType: string,
          meta: IlliquidPhysicalMeta | null | undefined,
        ) => {
          if (isLandSite(meta)) {
            const parts = [t("illiquid.typePicker.names.land")];
            if (meta?.landAreaM2 != null && meta.landAreaM2 > 0) {
              parts.push(formatLandAreaAmount(meta.landAreaM2, locale));
            }
            if (meta?.landUse) {
              parts.push(t(`illiquid.landUses.${meta.landUse}`));
            }
            return parts.join(" · ");
          }
          if (isMiscItem(meta)) {
            const parts = [t("illiquid.typePicker.names.misc")];
            if (
              meta?.miscKind === "art" ||
              meta?.miscKind === "jewelry" ||
              meta?.miscKind === "machinery" ||
              meta?.miscKind === "other"
            ) {
              parts.push(t(`illiquid.miscKinds.${meta.miscKind}`));
            }
            return parts.join(" · ");
          }
          const label = accountTypeListLabel(accountType);
          const keys = valuablePreciousMetalWhisperKeys(meta);
          if (!keys) return label;
          const extra = [
            keys.metal ? t(`illiquid.metals.${keys.metal}`) : null,
            keys.form ? t(`illiquid.forms.${keys.form}`) : null,
          ].filter((part) => part != null);
          return [label, ...extra].join(" · ");
        },
        linkedLoanOpenAria: (name: string) =>
          formatMessage(t.raw("illiquid.linkedLoanOpenAria"), { name }),
        stripAria: t("illiquid.stripAria"),
        stripIncluded: t("illiquid.stripIncluded"),
        stripAssets: t("illiquid.stripAssets"),
        stripYourValueHint: t("illiquid.stripYourValueHint"),
        notIncluded: t("illiquid.notIncluded"),
        stripNoneIncluded: t("illiquid.stripNoneIncluded"),
        stripNotIncluded: (count: number) =>
          t("illiquid.stripNotIncluded", { count }),
      },
      accountTypeOptions,
      formatAccountComposition,
      buildAccountTreasuryRows,
      treasuryMeterAria,
      primaryLogbookAction,
      emptyHintForAccount,
      logbookEventsHintForAccount,
      holdingsLabelForAccount,
      activityStatsAriaForAccount,
      valueLabelForAccount,
      navActionLabel,
      table: {
        account: t("table.account"),
        type: t("table.type"),
        owner: t("table.owner"),
        holdings: t("table.holdings"),
        events: t("table.events"),
        value: t("table.value"),
        asOf: t("table.asOf"),
        included: t("table.included"),
        includedYes: t("table.includedYes"),
        includedNo: t("table.includedNo"),
        actions: t("table.actions"),
        listAria: t("table.listAria"),
        viewAccountHubAria: (name: string) =>
          formatMessage(t.raw("table.viewAccountHubAria"), { name }),
        statementClosing: (amount: string, date: string) =>
          formatMessage(t.raw("table.statementClosing"), { amount, date }),
        statementClosingAmount: (amount: string) =>
          formatMessage(t.raw("table.statementClosingAmount"), { amount }),
        statementGapLine: (period: string, delta: string) =>
          formatMessage(t.raw("table.statementGapLine"), { period, delta }),
        statementGapHint: t("table.statementGapHint"),
        editAccountAria: (name: string) =>
          formatMessage(t.raw("table.editAccountAria"), { name }),
        connectionConnected: t("table.connectionConnected"),
        connectionError: t("table.connectionError"),
        connectionErrorBtc: t("table.connectionErrorBtc"),
        connectionDisconnected: t("table.connectionDisconnected"),
        sourceManual: t("table.sourceManual"),
        sourceConnected: t("table.sourceConnected"),
        sourceWatchOnly: t("table.sourceWatchOnly"),
        sourceDisconnected: t("table.sourceDisconnected"),
        sourceLabels: {
          manual: t("table.sourceManual"),
          connected: t("table.sourceConnected"),
          watchOnly: t("table.sourceWatchOnly"),
          disconnected: t("table.sourceDisconnected"),
        },
        connectionConnectedAria: t("table.connectionConnectedAria"),
        connectionConnectedCountAria: (count: number) =>
          t("table.connectionConnectedCountAria", { count }),
        connectionConnectedAriaBtc: t("table.connectionConnectedAriaBtc"),
        connectionErrorAria: t("table.connectionErrorAria"),
        connectionErrorAriaBtc: t("table.connectionErrorAriaBtc"),
        connectionDisconnectedAria: t("table.connectionDisconnectedAria"),
        connectionDisconnectedAriaBtc: t("table.connectionDisconnectedAriaBtc"),
        nativeCurrencyCueAria: (code: string) =>
          formatMessage(t.raw("table.nativeCurrencyCueAria"), { code }),
        ownerUnassigned: t("table.ownerUnassigned"),
        bankUnassigned: t("table.bankUnassigned"),
        ownerGroupCount: (count: number) =>
          t("table.ownerGroupCount", { count }),
        ownerGroupAria: (name: string, count: number, amount: string) =>
          formatMessage(t.raw("table.ownerGroupAria"), {
            name,
            count: String(count),
            amount,
          }),
        ownerMoved: t("table.ownerMoved"),
        ownerMoveFailed: t("table.ownerMoveFailed"),
      },
      summary: {
        accounts: t("summary.accounts"),
        holdings: t("summary.holdings"),
        events: t("summary.events"),
        expandAria: t("summary.expandAria"),
        sourceSplit: (connected: number, manual: number) =>
          formatMessage(t.raw("summary.sourceSplit"), {
            connected,
            manual,
          }),
      },
      toolbar: {
        addAccount: t("toolbar.addAccount"),
        import: t("toolbar.import"),
        viewAria: t("toolbar.viewAria"),
        viewList: t("toolbar.viewList"),
        viewByOwner: t("toolbar.viewByOwner"),
        viewByBank: t("toolbar.viewByBank"),
      },
      export: {
        export: t("export.export"),
        exportAria: t("export.exportAria"),
        csv: t("export.csv"),
        pdfReport: t("export.pdfReport"),
        pdfPreparing: t("export.pdfPreparing"),
        menuAria: t("export.menuAria"),
        actionsSection: t("export.actionsSection"),
        exportSection: t("export.exportSection"),
      },
      pdf: {
        title: t("pdf.title"),
        heroLabel: t("pdf.heroLabel"),
        accounts: t("pdf.accounts"),
        holdings: t("pdf.holdings"),
        events: t("pdf.events"),
        cash: t("pdf.cash"),
        equities: t("pdf.equities"),
        btc: t("pdf.btc"),
        compositionTitle: t("pdf.compositionTitle"),
        detailTitle: t("pdf.detailTitle"),
        colCurrency: t("pdf.colCurrency"),
        brand: t("pdf.brand"),
        confidential: t("pdf.confidential"),
        personalData: t("pdf.personalData"),
        generatedTemplate: t.raw("pdf.generated") as string,
        footer: t("pdf.footer"),
        footerSecondary: t("pdf.footerSecondary"),
        pageOf: t.raw("pdf.pageOf") as string,
        showingOf: t.raw("pdf.showingOf") as string,
        truncatedCsvHint: t("pdf.truncatedCsv"),
        refTemplate: t.raw("pdf.ref") as string,
      },
      toast: {
        nothingToExport: t("toast.nothingToExport"),
        pdfDownloaded: t("toast.pdfDownloaded"),
        pdfFailed: t("toast.pdfFailed"),
        csvExported: t("toast.csvExported"),
        csvExportedDescription: (count: number) =>
          formatMessage(t.raw("toast.csvExportedDescription"), { count }),
      },
      empty: {
        title: t("empty.title"),
        description: t("empty.description"),
        descriptionHousehold: t("empty.descriptionHousehold"),
        descriptionPortfolio: t("empty.descriptionPortfolio"),
        addAccount: t("empty.addAccount"),
      },
      integrations: {
        title: t("integrations.title"),
        openIntegrations: t("integrations.openIntegrations"),
      },
      netWorthBand: {
        title: t("netWorthBand.title"),
        label: t("netWorthBand.label"),
        empty: t("netWorthBand.empty"),
        clear: t("netWorthBand.clear"),
        shareLessThanOne: t("netWorthBand.shareLessThanOne"),
        shareOfAssets: t("netWorthBand.shareOfAssets"),
        group: (group: AccountsNetWorthGroup) =>
          t(`netWorthBand.groups.${group}`),
        arcAria: (group: string, amount: string, share: string) =>
          formatMessage(t.raw("netWorthBand.arcAria"), {
            group,
            amount,
            share,
          }),
        arcAriaNoShare: (group: string, amount: string) =>
          formatMessage(t.raw("netWorthBand.arcAriaNoShare"), {
            group,
            amount,
          }),
        breakdown: (assets: string, debts: string) =>
          formatMessage(t.raw("netWorthBand.breakdown"), { assets, debts }),
        assetsOnly: (assets: string) =>
          formatMessage(t.raw("netWorthBand.assetsOnly"), { assets }),
        accountCount: (count: number) =>
          t("netWorthBand.accountCount", { count }),
        positionCount: (count: number) =>
          t("netWorthBand.positionCount", { count }),
        filtered: (group: string, count: number) =>
          t("netWorthBand.filtered", { group, count }),
        filterCleared: t("netWorthBand.filterCleared"),
      },
      form: {
        eyebrowNew: t("form.eyebrowNew"),
        eyebrowEdit: t("form.eyebrowEdit"),
        titleCreate: t("form.titleCreate"),
        descriptionCreate: t("form.descriptionCreate"),
        descriptionCreateHousehold: t("form.descriptionCreateHousehold"),
        descriptionCreatePortfolio: t("form.descriptionCreatePortfolio"),
        fields: {
          name: t("form.fields.name"),
          namePlaceholder: t("form.fields.namePlaceholder"),
          type: t("form.fields.type"),
          nativeCurrency: t("form.fields.nativeCurrency"),
          nativeCurrencyHint: t("form.fields.nativeCurrencyHint"),
          accountCurrency: t("form.fields.accountCurrency"),
          accountCurrencyFxHint: (native: string, base: string) =>
            formatMessage(t.raw("form.fields.accountCurrencyFxHint"), {
              native,
              base,
            }),
          statementCurrency: t("form.fields.statementCurrency"),
          statementCurrencyFxHint: (native: string, base: string) =>
            formatMessage(t.raw("form.fields.statementCurrencyFxHint"), {
              native,
              base,
            }),
          btcAsset: t("form.fields.btcAsset"),
          btcAssetName: t("form.fields.btcAssetName"),
          btcAssetHint: (base: string) =>
            formatMessage(t.raw("form.fields.btcAssetHint"), { base }),
          chain: t("form.fields.chain"),
          chainBitcoinTitle: t("form.fields.chainBitcoinTitle"),
          chainBitcoinMeta: t("form.fields.chainBitcoinMeta"),
          chainBitcoinLine: t("form.fields.chainBitcoinLine"),
          chainXbtTitle: t("form.fields.chainXbtTitle"),
          chainXbtMeta: t("form.fields.chainXbtMeta"),
          chainXbtLine: t("form.fields.chainXbtLine"),
          chainLocked: t("form.fields.chainLocked"),
          chainXbtPlaceholder: t("form.fields.chainXbtPlaceholder"),
          household: t("form.fields.household"),
          householdHint: t("form.fields.householdHint"),
          owner: t("form.fields.owner"),
          ownerPlaceholder: t("form.fields.ownerPlaceholder"),
          attribution: t("form.fields.attribution"),
          attributionHint: t("form.fields.attributionHint"),
          attributionOptions: {
            unassigned: t("form.fields.attributionOptions.unassigned"),
            mine: t("form.fields.attributionOptions.mine"),
            joint: t("form.fields.attributionOptions.joint"),
            partner: t("form.fields.attributionOptions.partner"),
          },
          identityOptional: t("form.fields.identityOptional"),
          identityShow: t("form.fields.identityShow"),
          identityHide: t("form.fields.identityHide"),
          cashTypeHint: t("form.fields.cashTypeHint"),
          depotTypeHint: t("form.fields.depotTypeHint"),
          walletTypeHint: t("form.fields.walletTypeHint"),
          exchangeTypeHint: t("form.fields.exchangeTypeHint"),
          loanTypeHint: t("form.fields.loanTypeHint"),
          membershipTypeHint: t("form.fields.membershipTypeHint"),
          otherTypeHint: t("form.fields.otherTypeHint"),
          illiquidTypeHint: t("form.fields.illiquidTypeHint"),
          yourValue: t("form.fields.yourValue"),
          valueAsOf: t("form.fields.valueAsOf"),
          includeInTotal: t("form.fields.includeInTotal"),
          savingsAccount: t("form.fields.savingsAccount"),
          savingsAccountHint: t("form.fields.savingsAccountHint"),
          statementBook: t("form.fields.statementBook"),
          statementBookHint: t("form.fields.statementBookHint"),
          statementBookLockedActivity: t(
            "form.fields.statementBookLockedActivity",
          ),
          statementBookLockedKeep: t("form.fields.statementBookLockedKeep"),
          statementBookLockedConnected: t(
            "form.fields.statementBookLockedConnected",
          ),
          includeOn: t("form.fields.includeOn"),
          includeOff: t("form.fields.includeOff"),
          linkedLoan: t("form.fields.linkedLoan"),
          linkedLoanNone: t("form.fields.linkedLoanNone"),
          remainingPrincipal: t("form.fields.remainingPrincipal"),
          remainingAsOf: t("form.fields.remainingAsOf"),
          originalPrincipal: t("form.fields.originalPrincipal"),
          originalPrincipalHint: t("form.fields.originalPrincipalHint"),
          purchaseAmount: t("form.fields.purchaseAmount"),
          purchaseDate: t("form.fields.purchaseDate"),
          cashIdentityEmptyHint: t("form.fields.cashIdentityEmptyHint"),
          depotIdentityEmptyHint: t("form.fields.depotIdentityEmptyHint"),
          exchangeIdentityEmptyHint: t("form.fields.exchangeIdentityEmptyHint"),
          typeLockedActuals: t("form.fields.typeLockedActuals"),
          portemonnaieLocked: t("form.fields.portemonnaieLocked"),
          typeLockedActivity: t("form.fields.typeLockedActivity"),
          typeLockedConnected: t("form.fields.typeLockedConnected"),
          bankIdentity: t("form.fields.bankIdentity"),
          brokerIdentity: t("form.fields.brokerIdentity"),
          institution: t("form.fields.institution"),
          institutionPlaceholder: t("form.fields.institutionPlaceholder"),
          institutionHint: t("form.fields.institutionHint"),
          broker: t("form.fields.broker"),
          brokerPlaceholder: t("form.fields.brokerPlaceholder"),
          brokerHint: t("form.fields.brokerHint"),
          iban: t("form.fields.iban"),
          ibanPlaceholder: t("form.fields.ibanPlaceholder"),
          ibanHint: t("form.fields.ibanHint"),
          ibanRemove: t("form.fields.ibanRemove"),
          depotRef: t("form.fields.depotRef"),
          depotRefPlaceholder: t("form.fields.depotRefPlaceholder"),
          depotRefHint: t("form.fields.depotRefHint"),
          exchangeIdentity: t("form.fields.exchangeIdentity"),
          exchange: t("form.fields.exchange"),
          exchangePlaceholder: t("form.fields.exchangePlaceholder"),
          exchangeUid: t("form.fields.exchangeUid"),
          exchangeUidPlaceholder: t("form.fields.exchangeUidPlaceholder"),
          walletIdentity: t("form.fields.walletIdentity"),
          network: t("form.fields.network"),
          networkNone: t("form.fields.networkNone"),
          networkOptions: {
            bitcoin: t("form.fields.networkOptions.bitcoin"),
            liquid: t("form.fields.networkOptions.liquid"),
            other: t("form.fields.networkOptions.other"),
          },
          walletRef: t("form.fields.walletRef"),
          walletRefPlaceholder: t("form.fields.walletRefPlaceholder"),
          walletRefHint: t("form.fields.walletRefHint"),
          notes: t("form.fields.notes"),
          notesPlaceholder: t("form.fields.notesPlaceholder"),
        },
        actions: {
          cancel: t("form.actions.cancel"),
          back: t("form.actions.back"),
          addAccount: t("form.actions.addAccount"),
          saveChanges: t("form.actions.saveChanges"),
          deleteAccount: t("form.actions.deleteAccount"),
        },
        delete: {
          title: t("form.delete.title"),
          description: t("form.delete.description"),
          titleLinked: (account: string) =>
            formatMessage(t.raw("form.delete.titleLinked"), { account }),
          leadLinked: t("form.delete.leadLinked"),
          itemActivity: (count: number) =>
            formatMessage(t.raw("form.delete.itemActivity"), {
              count: String(count),
            }),
          itemActuals: (count: number) =>
            formatMessage(t.raw("form.delete.itemActuals"), {
              count: String(count),
            }),
          itemHoldings: (count: number) =>
            formatMessage(t.raw("form.delete.itemHoldings"), {
              count: String(count),
            }),
          itemStatements: (count: number) =>
            formatMessage(t.raw("form.delete.itemStatements"), {
              count: String(count),
            }),
          itemBankLink: t("form.delete.itemBankLink"),
          itemWatchOnly: t("form.delete.itemWatchOnly"),
          alsoDelete: t("form.delete.alsoDelete"),
          reassign: t("form.delete.reassign"),
          reassignLabel: t("form.delete.reassignLabel"),
          reassignPlaceholder: t("form.delete.reassignPlaceholder"),
          reassignEmpty: t("form.delete.reassignEmpty"),
          cancel: t("form.delete.cancel"),
          confirm: t("form.delete.confirm"),
          confirmLinked: t("form.delete.confirmLinked"),
          confirmReassign: t("form.delete.confirmReassign"),
        },
        ibanRemove: {
          title: t("form.ibanRemove.title"),
          body: t("form.ibanRemove.body"),
        },
        typePicker: {
          name: (type: string) => {
            const key = accountFormTypePickerKey(type);
            return key
              ? t(`form.typePicker.names.${key}`)
              : accountTypeLabel(type);
          },
          line: (type: string) => {
            const key = accountFormTypePickerKey(type);
            return key ? t(`form.typePicker.lines.${key}`) : "";
          },
          placeholder: (type: string) => {
            const key = accountFormTypePickerKey(type);
            return key
              ? t(`form.typePicker.placeholders.${key}`)
              : t("form.fields.namePlaceholder");
          },
          extra: (type: string) => {
            const key = accountFormTypePickerExtraKey(type);
            return key ? t(`form.typePicker.extra.${key}`) : null;
          },
          lentName: t("form.typePicker.names.lent"),
          lentLine: t("form.typePicker.lines.lent"),
          change: t("form.typePicker.change"),
          portemonnaieName: t("form.typePicker.names.portemonnaie"),
          portemonnaieLine: t("form.typePicker.lines.portemonnaie"),
          portemonnaieTaken: t("form.typePicker.lines.portemonnaieTaken"),
          portemonnaieTakenYou: t("form.typePicker.lines.portemonnaieTakenYou"),
          portemonnaiePlaceholder: t(
            "form.typePicker.placeholders.portemonnaie",
          ),
        },
        toast: {
          invalidName: t("form.toast.invalidName"),
          chainRequired: t("form.toast.chainRequired"),
          added: t("form.toast.added"),
          updated: t("form.toast.updated"),
          removed: t("form.toast.removed"),
          ibanRemoved: t("form.toast.ibanRemoved"),
          reassigned: t("form.toast.reassigned"),
          couldNotAdd: t("form.toast.couldNotAdd"),
          couldNotSave: t("form.toast.couldNotSave"),
          couldNotDelete: t("form.toast.couldNotDelete"),
          couldNotSaveAccount: t("form.toast.couldNotSaveAccount"),
          failedCreate: t("form.toast.failedCreate"),
          failedUpdate: t("form.toast.failedUpdate"),
          failedDelete: t("form.toast.failedDelete"),
          failedSave: t("form.toast.failedSave"),
          unknownError: t("form.toast.unknownError"),
          refreshFailed: t("form.toast.refreshFailed"),
        },
      },
      detail: {
        eyebrow: t("detail.eyebrow"),
        identity: t("detail.identity"),
        institution: t("detail.institution"),
        iban: t("detail.iban"),
        ibanMasked: t("detail.ibanMasked"),
        externalRef: t("detail.externalRef"),
        network: t("detail.network"),
        notes: t("detail.notes"),
        connectionConnected: t("detail.connectionConnected"),
        connectionError: t("detail.connectionError"),
        connectionDisconnected: t("detail.connectionDisconnected"),
        sourceManual: t("detail.sourceManual"),
        sourceConnected: t("detail.sourceConnected"),
        sourceWatchOnly: t("detail.sourceWatchOnly"),
        sourceDisconnected: t("detail.sourceDisconnected"),
        connectedCashHint: t("detail.connectedCashHint"),
        connectedWatchHint: t("detail.connectedWatchHint"),
        /** Soft AIS line in panel header — bank accounts only, never BTC. */
        aisLinkErrorHint: t("detail.aisLinkErrorHint"),
        holdings: t("detail.holdings"),
        logbookEvents: t("detail.logbookEvents"),
        aum: t("detail.aum"),
        netFlow: t("detail.netFlow"),
        netFlowHint: t("detail.netFlowHint"),
        costBasis: t("detail.costBasis"),
        unrealizedVsCost: t("detail.unrealizedVsCost"),
        costBasisEstimateTip: t("detail.costBasisEstimateTip"),
        unrealizedPnlTip: t("detail.unrealizedPnlTip"),
        unrealizedPnlTipWatch: t("detail.unrealizedPnlTipWatch"),
        treasuryComposition: t("detail.treasuryComposition"),
        quickActions: t("detail.quickActions"),
        viewFleetPositions: t("detail.viewFleetPositions"),
        viewCashBalance: t("detail.viewCashBalance"),
        viewBtcHoldings: t("detail.viewBtcHoldings"),
        recordWithdrawal: t("detail.recordWithdrawal"),
        openCash: t("detail.openCash"),
        openCashHint: t("detail.openCashHint"),
        recordRepayment: t("detail.recordRepayment"),
        viewLogbook: t("detail.viewLogbook"),
        editAccount: t("detail.editAccount"),
      },
      merge: {
        menu: t("merge.menu"),
        title: t("merge.title"),
        stepPick: t("merge.stepPick"),
        stepPreview: t("merge.stepPreview"),
        stepConfirm: t("merge.stepConfirm"),
        pickLegend: t("merge.pickLegend"),
        partnerLegend: t("merge.partnerLegend"),
        stays: t("merge.stays"),
        arrives: t("merge.arrives"),
        since: (year: string) => t("merge.since", { year }),
        bookings: (count: number) => t("merge.bookings", { count }),
        liveLink: t("merge.liveLink"),
        noLink: t("merge.noLink"),
        next: t("merge.next"),
        back: t("merge.back"),
        confirm: t("merge.confirm"),
        cancel: t("merge.cancel"),
        overlap: (start: string, end: string, days: number) =>
          t("merge.overlap", { start, end, days }),
        noOverlap: t("merge.noOverlap"),
        dupes: (count: number) => t("merge.dupes", { count }),
        moves: (count: number) => t("merge.moves", { count }),
        ambiguous: (count: number) => t("merge.ambiguous", { count }),
        keepBoth: t("merge.keepBoth"),
        dropOne: t("merge.dropOne"),
        balance: (amount: string) => t("merge.balance", { amount }),
        balanceFromLink: (date: string) => t("merge.balanceFromLink", { date }),
        nameStays: (name: string) => t("merge.nameStays", { name }),
        linkMoves: t("merge.linkMoves"),
        oldLinkRevoked: t("merge.oldLinkRevoked"),
        refs: (input: {
          contracts: number;
          rules: number;
          receipts: number;
          name: string;
        }) => t("merge.refs", input),
        toast: t("merge.toast"),
        undo: t("merge.undo"),
        undoDone: t("merge.undoDone"),
        settingsLine: (merged: string, until: string) =>
          t("merge.settingsLine", { merged, until }),
        refusedKind: t("merge.refusedKind"),
        refusedCurrency: t("merge.refusedCurrency"),
        refusedOwner: t("merge.refusedOwner"),
        needChoice: t("merge.needChoice"),
        noPartner: t("merge.noPartner"),
        confirmLead: t("merge.confirmLead"),
        couldNot: t("merge.couldNot"),
        loading: t("merge.loading"),
      },
      statement: {
        action: t("statement.action"),
        title: t("statement.title"),
        description: t("statement.description"),
        start: t("statement.start"),
        end: t("statement.end"),
        presets: {
          thisMonth: t("statement.presets.thisMonth"),
          lastQuarter: t("statement.presets.lastQuarter"),
          thisYear: t("statement.presets.thisYear"),
          last12Months: t("statement.presets.last12Months"),
        },
        create: t("statement.create"),
        creating: t("statement.creating"),
        download: t("statement.download"),
        open: t("statement.open"),
        share: t("statement.share"),
        sharing: t("statement.sharing"),
        changePeriod: t("statement.changePeriod"),
        rangeError: t("statement.rangeError"),
        tooLong: t("statement.tooLong"),
        couldNot: t("statement.couldNot"),
        ready: t("statement.ready"),
        previewTitle: t("statement.previewTitle"),
        bookNote: t("statement.bookNote"),
        shareText: t.raw("statement.shareText") as string,
        pdf: {
          title: t("statement.pdf.title"),
          opening: t("statement.pdf.opening"),
          closing: t("statement.pdf.closing"),
          inflow: t("statement.pdf.inflow"),
          outflow: t("statement.pdf.outflow"),
          net: t("statement.pdf.net"),
          movements: t("statement.pdf.movements"),
          colDate: t("statement.pdf.colDate"),
          colText: t("statement.pdf.colText"),
          colAmount: t("statement.pdf.colAmount"),
          colBalance: t("statement.pdf.colBalance"),
          empty: t("statement.pdf.empty"),
          brand: t("statement.pdf.brand"),
          confidential: t("statement.pdf.confidential"),
          personalData: t("statement.pdf.personalData"),
          generated: t.raw("statement.pdf.generated") as string,
          footer: t("statement.pdf.footer"),
          footerSecondary: t("statement.pdf.footerSecondary"),
          pageOf: t.raw("statement.pdf.pageOf") as string,
          showingOf: t.raw("statement.pdf.showingOf") as string,
          truncatedCsv: t("statement.pdf.truncatedCsv"),
          ref: t.raw("statement.pdf.ref") as string,
          snapshotNote: t("statement.pdf.snapshotNote"),
          importedNote: t("statement.pdf.importedNote"),
          loanPrincipal: t("statement.pdf.loanPrincipal"),
          loanPrincipalHint: t("statement.pdf.loanPrincipalHint"),
        },
      },
    }),
    [
      accountTypeLabel,
      accountTypeListLabel,
      accountRowTypeLabel,
      accountTypeOptions,
      activityStatsAriaForAccount,
      buildAccountTreasuryRows,
      emptyHintForAccount,
      formatAccountComposition,
      holdingsLabelForAccount,
      valueLabelForAccount,
      logbookEventsHintForAccount,
      navActionLabel,
      locale,
      primaryLogbookAction,
      t,
      treasuryMeterAria,
    ],
  );
}

export type AccountsCopy = ReturnType<typeof useAccountsCopy>;
