"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { ConnectionProviderId } from "@/lib/captain/connections/connection-provider-registry-shared";
import type {
  ConnectionCardAction,
  ConnectionStatusPart,
} from "@/lib/captain/connections/connection-status-shared";

export function useConnectionsCopy() {
  const t = useTranslations("connections");
  const formatLocale = useFormatLocale();

  const formatWhen = useCallback(
    (iso: string) => {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return "";
      return date.toLocaleString(formatLocale, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    },
    [formatLocale],
  );

  const valueSentence = useCallback(
    (id: ConnectionProviderId) => {
      switch (id) {
        case "finapi":
          return t("value.finapi");
        case "banksapi":
          return t("value.banksapi");
        case "etoro":
          return t("value.etoro");
        case "ibkr":
          return t("value.ibkr");
        case "robinhood":
          return t("value.robinhood");
      }
    },
    [t],
  );

  const aboutBody = useCallback(
    (id: ConnectionProviderId) => {
      switch (id) {
        case "finapi":
          return t("about.finapi");
        case "banksapi":
          return t("about.banksapi");
        case "etoro":
          return t("about.etoro");
        case "ibkr":
          return t("about.ibkr");
        case "robinhood":
          return t("about.robinhood");
      }
    },
    [t],
  );

  const consentHint = useCallback(
    (id: ConnectionProviderId) => {
      switch (id) {
        case "finapi":
          return t("consent.finapi");
        case "banksapi":
          return t("consent.banksapi");
        case "etoro":
          return t("consent.etoro");
        case "ibkr":
          return t("consent.ibkr");
        case "robinhood":
          return t("consent.robinhood");
      }
    },
    [t],
  );

  const scopeLine = useCallback(
    (id: ConnectionProviderId, key: string) => {
      if (id === "finapi") {
        if (key === "balances") return t("scope.finapi.balances");
        if (key === "bookings") return t("scope.finapi.bookings");
        return t("scope.finapi.custody");
      }
      if (id === "banksapi") {
        if (key === "balances") return t("scope.banksapi.balances");
        if (key === "bookings") return t("scope.banksapi.bookings");
        return t("scope.banksapi.custody");
      }
      if (id === "etoro") {
        if (key === "positions") return t("scope.etoro.positions");
        if (key === "trades") return t("scope.etoro.trades");
        if (key === "dividends") return t("scope.etoro.dividends");
        return t("scope.etoro.cash");
      }
      if (id === "ibkr") {
        if (key === "positions") return t("scope.ibkr.positions");
        if (key === "cash") return t("scope.ibkr.cash");
        return t("scope.ibkr.dividends");
      }
      if (key === "positions") return t("scope.robinhood.positions");
      return t("scope.robinhood.cash");
    },
    [t],
  );

  const actionLabel = useCallback(
    (action: ConnectionCardAction) => {
      switch (action) {
        case "connect":
          return t("action.connect");
        case "connected":
          return t("action.connected");
        case "coming":
          return t("action.coming");
        case "unavailable":
          return t("action.unavailable");
        case "error":
          return t("action.error");
        case "import":
          return t("action.import");
      }
    },
    [t],
  );

  const statusLine = useCallback(
    (parts: readonly ConnectionStatusPart[]) => {
      const bits: string[] = [];
      for (const part of parts) {
        if (part.kind === "lastSync") {
          const when = formatWhen(part.at);
          if (when) bits.push(t("status.lastSync", { when }));
        } else if (part.kind === "accounts") {
          bits.push(t("status.accounts", { count: part.count }));
        } else if (part.kind === "errors") {
          bits.push(t("status.errors", { count: part.count }));
        } else if (part.days < 0) {
          bits.push(t("status.reconsentOverdue"));
        } else if (part.days === 0) {
          bits.push(t("status.reconsentToday"));
        } else {
          bits.push(t("status.reconsentIn", { days: part.days }));
        }
      }
      return bits.length > 0 ? bits.join(" · ") : null;
    },
    [formatWhen, t],
  );

  return {
    catalogLabel: t("catalogLabel"),
    categoryBank: t("category.bank"),
    categoryBroker: t("category.broker"),
    sandboxMeta: t("sandboxMeta"),
    trustReadOnly: t("trust.readOnly"),
    trustRevocable: t("trust.revocable"),
    trustBooks: t("trust.booksInFrankfurt"),
    menuMore: (provider: string) => t("menu.more", { provider }),
    menuDocs: t("menu.docs"),
    menuPrivacy: t("menu.privacy"),
    menuSync: t("menu.sync"),
    menuDisconnect: t("menu.disconnect"),
    menuRenew: t("menu.renew"),
    menuAdd: t("menu.addAccounts"),
    toastSyncOk: t("toast.syncOk"),
    toastSyncFailed: t("toast.syncFailed"),
    toastDisconnectOk: t("toast.disconnectOk"),
    toastDisconnectFailed: t("toast.disconnectFailed"),
    toastNoDepot: t("toast.noDepot"),
    stepLabel: (current: number, total: number) =>
      t("flow.step", { current, total }),
    closeLabel: t("flow.close"),
    backLabel: t("flow.back"),
    nextLabel: t("flow.next"),
    aboutTitle: (provider: string) => t("flow.aboutTitle", { provider }),
    readOnly: t("flow.readOnly"),
    passwordBank: t("flow.passwordBank"),
    passwordBroker: t("flow.passwordBroker"),
    passwordFlex: t("flow.passwordFlex"),
    passwordNone: t("flow.passwordNone"),
    revocable: t("flow.revocable"),
    consentTitle: (provider: string) => t("flow.consentTitle", { provider }),
    consentTitleKey: (provider: string) =>
      t("flow.consentTitleKey", { provider }),
    consentTitleFlex: (provider: string) =>
      t("flow.consentTitleFlex", { provider }),
    consentTitleClosed: (provider: string) =>
      t("flow.consentTitleClosed", { provider }),
    consentContinue: t("flow.consentContinue"),
    consentContinueKey: t("flow.consentContinueKey"),
    consentContinueFlex: t("flow.consentContinueFlex"),
    dataIntro: t("flow.dataIntro"),
    successTitle: (count: number) => t("flow.successTitle", { count }),
    successEmpty: t("flow.successEmpty"),
    addMore: t("flow.addMore"),
    errorTitle: t("flow.errorTitle"),
    errorBody: t("flow.errorBody"),
    tryAgain: t("flow.tryAgain"),
    reconsentTitle: t("flow.reconsentTitle"),
    reconsentBody: t("flow.reconsentBody"),
    renew: t("flow.renew"),
    depotStep: {
      createTitle: (broker: string) => t("depotStep.createTitle", { broker }),
      chooseTitle: (broker: string) => t("depotStep.chooseTitle", { broker }),
      etoroHint: t("depotStep.etoroHint"),
      brokerHint: (broker: string) => t("depotStep.brokerHint", { broker }),
      loading: t("depotStep.loading"),
      targetLabel: t("depotStep.targetLabel"),
      createNewOption: t("depotStep.createNewOption"),
      nameLabel: t("depotStep.nameLabel"),
      namePlaceholder: (broker: string) =>
        t("depotStep.namePlaceholder", { broker }),
      currencyLabel: t("depotStep.currencyLabel"),
      ownerLabel: t("depotStep.ownerLabel"),
      ownerPlaceholder: t("depotStep.ownerPlaceholder"),
      deferredHint: t("depotStep.deferredHint"),
      immediateHint: t("depotStep.immediateHint"),
      existingHint: (name: string) => t("depotStep.existingHint", { name }),
      continueToKeys: t("depotStep.continueToKeys"),
      createAndConnect: t("depotStep.createAndConnect"),
      createAndContinue: t("depotStep.createAndContinue"),
      continueToBroker: (broker: string) =>
        t("depotStep.continueToBroker", { broker }),
      summaryDepot: t("depotStep.summaryDepot"),
      summaryNewBadge: t("depotStep.summaryNewBadge"),
      changeDepot: t("depotStep.changeDepot"),
      invalidName: t("depotStep.invalidName"),
      createFailed: t("depotStep.createFailed"),
      loadFailed: t("depotStep.loadFailed"),
    },
    valueSentence,
    aboutBody,
    consentHint,
    scopeLine,
    actionLabel,
    statusLine,
  };
}
