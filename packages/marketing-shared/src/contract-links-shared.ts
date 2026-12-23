/**
 * Public contract actions (§ 312k BGB cancellation button, § 356a BGB
 * withdrawal function). Pages live on the product app because they write
 * to the database; every footer (www + product) links here without login.
 */

import { type MarketingLocale, withLocaleQueryParam } from "./locale-shared";
import { joinOriginPath } from "./origins-shared";

/** Product-relative paths. German slugs are canonical; EN aliases render the same page. */
export const CONTRACT_ACTION_PATHS = {
  cancel: "/kuendigen",
  withdraw: "/widerrufen",
} as const;

/** English aliases (same page, locale from cookie / Accept-Language). */
export const CONTRACT_ACTION_ALIAS_PATHS = {
  cancel: "/cancel",
  withdraw: "/withdraw",
} as const;

/**
 * "Das war ich nicht" page (signed link from the receipt e-mail). Public:
 * the account owner may not be signed in on the device they read mail on.
 */
export const CONTRACT_ACTION_OBJECTION_PATH = "/einwand";

export const CONTRACT_ACTION_PUBLIC_PATHS: readonly string[] = [
  CONTRACT_ACTION_PATHS.cancel,
  CONTRACT_ACTION_PATHS.withdraw,
  CONTRACT_ACTION_ALIAS_PATHS.cancel,
  CONTRACT_ACTION_ALIAS_PATHS.withdraw,
  CONTRACT_ACTION_OBJECTION_PATH,
];

export type ContractActionLinkLabels = {
  /** § 312k — "Verträge hier kündigen" or equivalent. */
  cancel: string;
  /** § 356a — "Vertrag widerrufen" or equivalent. */
  withdraw: string;
};

const LABELS: Record<MarketingLocale, ContractActionLinkLabels> = {
  de: { cancel: "Verträge hier kündigen", withdraw: "Vertrag widerrufen" },
  en: { cancel: "Cancel contracts here", withdraw: "Withdraw from contract" },
  es: {
    cancel: "Cancelar contratos aquí",
    withdraw: "Desistir del contrato",
  },
  fr: {
    cancel: "Résilier les contrats ici",
    withdraw: "Se rétracter du contrat",
  },
  it: {
    cancel: "Disdire i contratti qui",
    withdraw: "Recedere dal contratto",
  },
  pt: {
    cancel: "Cancelar contratos aqui",
    withdraw: "Resolver o contrato",
  },
  nl: {
    cancel: "Contracten hier opzeggen",
    withdraw: "Contract herroepen",
  },
  da: {
    cancel: "Opsig aftaler her",
    withdraw: "Fortryd aftalen",
  },
  pl: {
    cancel: "Wypowiedz umowy tutaj",
    withdraw: "Odstąp od umowy",
  },
  el: {
    cancel: "Καταγγελία συμβάσεων εδώ",
    withdraw: "Υπαναχώρηση από τη σύμβαση",
  },
  ru: {
    cancel: "Расторгнуть договоры здесь",
    withdraw: "Отказаться от договора",
  },
};

export function contractActionLinkLabels(
  locale: string | null | undefined,
): ContractActionLinkLabels {
  const key = (locale ?? "").slice(0, 2).toLowerCase() as MarketingLocale;
  return LABELS[key] ?? LABELS.en;
}

export const CONTRACT_ACTION_LABEL_LOCALES = Object.keys(
  LABELS,
) as MarketingLocale[];

/** Absolute (or relative when origin is empty) product URLs for footers. */
export function contractActionHrefs(
  productOrigin: string,
  /** Language of the page the link sits on, so the form opens in it too. */
  locale?: MarketingLocale | null,
): {
  cancelHref: string;
  withdrawHref: string;
} {
  const href = (path: string) =>
    withLocaleQueryParam(joinOriginPath(productOrigin, path), locale);
  return {
    cancelHref: href(CONTRACT_ACTION_PATHS.cancel),
    withdrawHref: href(CONTRACT_ACTION_PATHS.withdraw),
  };
}
