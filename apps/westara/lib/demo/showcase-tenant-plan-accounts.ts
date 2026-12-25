/**
 * Account catalog builder for Familie Sommer (Showcase Seed v2).
 */

import { SHOWCASE, type ShowcasePersonKey } from "./showcase-tenant-config";
import { showcaseIbanForStorage } from "./showcase-tenant-iban";
import { cents, sid } from "./showcase-tenant-plan-math";
import type { ShowcaseAccount } from "./showcase-tenant-types";

export function buildShowcaseAccounts(
  savingsSplit: Map<string, number>,
  mortgage: number,
): ShowcaseAccount[] {
  const iban = (
    blz: string,
    account10: string,
  ): { last4: string; full: string } => {
    const stored = showcaseIbanForStorage(blz, account10);
    return { last4: stored.ibanLast4, full: stored.full };
  };
  const sparkasseIban = (account10: string) =>
    iban(SHOWCASE.blz.sparkasse, account10);
  const dkbIban = (account10: string) => iban(SHOWCASE.blz.dkb, account10);
  const ingIban = (account10: string) => iban(SHOWCASE.blz.ing, account10);

  const giroJanIban = sparkasseIban(SHOWCASE.accountNumbers.giroJan);
  const giroLenaIban = dkbIban(SHOWCASE.accountNumbers.giroLena);
  const jointIban = sparkasseIban(SHOWCASE.accountNumbers.joint);
  const notgroschenIban = ingIban(SHOWCASE.accountNumbers.notgroschen);
  const urlaubIban = iban(
    SHOWCASE.blz.santander,
    SHOWCASE.accountNumbers.urlaub,
  );

  const accounts: ShowcaseAccount[] = [
    account(
      "giroJan",
      "jan",
      "Sparkasse Girokonto Jan",
      "bank_cash",
      "mine",
      "Jan Sommer",
      "Sparkasse",
      null,
      giroJanIban,
      false,
      false,
      cents(SHOWCASE.operatingEur.giroJan),
      1,
    ),
    account(
      "giroLena",
      "lena",
      "DKB Girokonto Lena",
      "bank_cash",
      "mine",
      "Lena Sommer",
      "DKB",
      null,
      giroLenaIban,
      false,
      false,
      cents(SHOWCASE.operatingEur.giroLena),
      2,
    ),
    account(
      "joint",
      "jan",
      "Sparkasse Gemeinschaftskonto",
      "bank_cash",
      "joint",
      "Familie Sommer",
      "Sparkasse",
      null,
      jointIban,
      false,
      false,
      cents(SHOWCASE.operatingEur.joint),
      3,
    ),
    account(
      "notgroschen",
      "jan",
      "ING Tagesgeld Notgroschen",
      "bank_cash",
      "joint",
      "Familie Sommer",
      "ING",
      null,
      notgroschenIban,
      true,
      false,
      savingsSplit.get("notgroschen") ?? 0,
      4,
    ),
    account(
      "urlaub",
      "lena",
      "Santander Tagesgeld Urlaub",
      "bank_cash",
      "mine",
      "Lena Sommer",
      "Santander",
      null,
      urlaubIban,
      true,
      false,
      savingsSplit.get("urlaub") ?? 0,
      5,
    ),
    account(
      "card",
      "jan",
      "Santander Kreditkarte",
      "credit_card",
      "joint",
      "Familie Sommer",
      "Santander",
      null,
      null,
      false,
      false,
      cents(SHOWCASE.operatingEur.card),
      7,
    ),
    account(
      "wallet",
      "jan",
      "Portemonnaie Jan",
      "bank_cash",
      "mine",
      "Jan Sommer",
      null,
      null,
      null,
      false,
      true,
      cents(SHOWCASE.operatingEur.wallet),
      8,
    ),
    account(
      "walletLena",
      "lena",
      "Portemonnaie Lena",
      "bank_cash",
      "mine",
      "Lena Sommer",
      null,
      null,
      null,
      false,
      true,
      cents(SHOWCASE.operatingEur.walletLena),
      9,
    ),
    account(
      "depotJan",
      "jan",
      "ING Wertpapierdepot Jan",
      "bank_portfolio",
      "mine",
      "Jan Sommer",
      "ING",
      null,
      null,
      false,
      false,
      null,
      13,
    ),
    account(
      "depotLena",
      "lena",
      "DKB Wertpapierdepot Lena",
      "bank_portfolio",
      "mine",
      "Lena Sommer",
      "DKB",
      null,
      null,
      false,
      false,
      null,
      14,
    ),
    account(
      "depotJoint",
      "jan",
      "Postbank Gemeinschaftsdepot",
      "bank_portfolio",
      "joint",
      "Familie Sommer",
      "Postbank",
      null,
      null,
      false,
      false,
      null,
      15,
    ),
    account(
      "depotMia",
      "mia",
      "ING Juniordepot Mia",
      "bank_portfolio",
      "mine",
      "Mia Sommer",
      "ING",
      null,
      null,
      false,
      false,
      null,
      16,
    ),
    account(
      "btcWatch",
      "jan",
      "Bitcoin BTC Watch-only",
      "btc_wallet",
      "mine",
      "Jan Sommer",
      null,
      "bitcoin",
      null,
      false,
      false,
      null,
      17,
    ),
    account(
      "xbtWatch",
      "jan",
      "Bitcoin XBT Watch-only",
      "btc_wallet",
      "mine",
      "Jan Sommer",
      null,
      "xbt",
      null,
      false,
      false,
      null,
      18,
    ),
    account(
      "loan",
      "jan",
      "Deutsche Bank Baukredit",
      "loan",
      "joint",
      "Familie Sommer",
      "Deutsche Bank",
      null,
      null,
      false,
      false,
      null,
      19,
    ),
    account(
      "home",
      "jan",
      "Eigentumswohnung Neuberg",
      "home",
      "joint",
      "Familie Sommer",
      null,
      null,
      null,
      false,
      false,
      null,
      20,
    ),
    account(
      "carMain",
      "jan",
      "Kompaktwagen (3 J.)",
      "vehicle",
      "joint",
      "Familie Sommer",
      null,
      null,
      null,
      false,
      false,
      null,
      21,
    ),
    account(
      "carSecond",
      "lena",
      "Kleinwagen (5 J.)",
      "vehicle",
      "mine",
      "Lena Sommer",
      null,
      null,
      null,
      false,
      false,
      null,
      22,
    ),
    account(
      "valuableWatch",
      "jan",
      "Familienuhr (Erbstück)",
      "valuable",
      "mine",
      "Jan Sommer",
      null,
      null,
      null,
      false,
      false,
      null,
      23,
    ),
  ];
  accounts.forEach((row, index) => {
    row.sortOrder = index + 1;
  });

  const home = accounts.find((row) => row.key === "home");
  const loan = accounts.find((row) => row.key === "loan");
  if (!home || !loan) throw new Error("Showcase home or loan missing");
  home.includeInTotal = true;
  home.yourValueCents = cents(SHOWCASE.homeEur);
  home.linkedLoanKey = "loan";
  home.illiquidMeta = { livingSpaceM2: SHOWCASE.homeM2 };
  loan.remainingPrincipalCents = mortgage;

  const carMain = accounts.find((row) => row.key === "carMain");
  const carSecond = accounts.find((row) => row.key === "carSecond");
  const valuableWatch = accounts.find((row) => row.key === "valuableWatch");
  if (!carMain || !carSecond || !valuableWatch) {
    throw new Error("Showcase vehicle or valuable missing");
  }
  // M-40: Car 1 included; Car 2 and heirloom watch opt-in excluded (includeInTotal = false).
  carMain.includeInTotal = true;
  carMain.yourValueCents = cents(SHOWCASE.carMainEur);
  carSecond.includeInTotal = false;
  carSecond.yourValueCents = cents(SHOWCASE.carSecondEur);
  valuableWatch.includeInTotal = false;
  valuableWatch.yourValueCents = cents(SHOWCASE.valuableWatchEur);
  return accounts;
}

function account(
  key: string,
  owner: ShowcasePersonKey,
  name: string,
  accountType: string,
  attribution: ShowcaseAccount["attribution"],
  ownerLabel: string,
  institutionName: string | null,
  network: string | null,
  ibanRow: { last4: string; full: string } | null,
  savingsAccount: boolean,
  isPortemonnaie: boolean,
  endingCents: number | null,
  sortOrder: number,
): ShowcaseAccount {
  return {
    key,
    id: sid(`account:${key}`),
    owner,
    name,
    slug: key,
    accountType,
    attribution,
    ownerLabel,
    institutionName,
    network,
    ibanLast4: ibanRow?.last4 ?? null,
    ibanFull: ibanRow?.full ?? null,
    savingsAccount,
    isPortemonnaie,
    includeInTotal: false,
    yourValueCents: null,
    remainingPrincipalCents: null,
    linkedLoanKey: null,
    illiquidMeta: null,
    endingCents,
    openingCents: null,
    sortOrder,
  };
}
