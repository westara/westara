/**
 * Locked Lynch education copy for Finanzwerte.
 * Runtime UI reads `fleet.investingPrinciples` in the locale catalogs.
 * These objects are the character lock the catalogs must match.
 */

export const INVESTING_PRINCIPLES_PRODUCT_NAME = "Westara Software";

/** Bare poster footer. Do not ship this line alone. */
export const INVESTING_PRINCIPLES_BARE_POSTER_FOOTER =
  "MAGELLAN FUND · 1977–1990 · 29.2% ANNUALISED";

export const INVESTING_PRINCIPLE_IDS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
] as const;

export const INVESTING_PRINCIPLE_NUMERALS = [
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
] as const;

export type InvestingPrincipleId = (typeof INVESTING_PRINCIPLE_IDS)[number];

export type InvestingPrincipleRule = {
  title: string;
  oneLiner: string;
};

export type InvestingPrinciplesCopy = {
  sheetTitle: string;
  sheetSubtitle: string;
  entryLink: string;
  entryHint: string;
  closeAria: string;
  credit: string;
  creditShort: string;
  disclaimer: string;
  rules: Record<InvestingPrincipleId, InvestingPrincipleRule>;
};

/** L-163 PASS. Ship verbatim. No softer German. */
export const INVESTING_PRINCIPLES_DE: InvestingPrinciplesCopy = {
  sheetTitle: "Prinzipien langfristigen Investierens",
  sheetSubtitle: "Nach Peter Lynch",
  entryLink: "Anlegerprinzipien",
  entryHint: "Zehn Regeln für den langen Horizont",
  closeAria: "Schließen",
  credit:
    "Historische Angabe zur Quelle: Fidelity Magellan Fund unter Peter Lynch, 1977–1990, 29,2 % p. a. — nicht die Wertentwicklung von Westara Software. Vergangene Wertentwicklung ist kein zuverlässiger Indikator für künftige Ergebnisse. Keine Anlageberatung.",
  creditShort:
    "Quelle historisch: Magellan Fund (Lynch / Fidelity), 1977–1990, 29,2 % p. a. · nicht Westara · keine Prognose · keine Anlageberatung.",
  disclaimer: "Keine Bank. Keine Anlage-, Steuer- oder Rechtsberatung.",
  rules: {
    "1": {
      title: "In was du kennst investieren",
      oneLiner: "Die besten Ideen kommen aus deinem Alltag",
    },
    "2": {
      title: "Mach deine Hausaufgaben",
      oneLiner: "Fakten schlagen Prognosen",
    },
    "3": {
      title: "Schau dir die Geschichte an",
      oneLiner: "Verstehe, warum dieses Unternehmen gewinnt",
    },
    "4": {
      title: "Marktprognosen ignorieren",
      oneLiner: "Niemand weiß, wohin der Markt geht",
    },
    "5": {
      title: "Langfristig investieren",
      oneLiner: "Zeit ist der größte Verbündete des Zinseszins",
    },
    "6": {
      title: "Wisse, welche Art Aktie du hältst",
      oneLiner: "Jede Kategorie braucht eine andere Strategie",
    },
    "7": {
      title: "Starke Fundamentals kaufen",
      oneLiner: "Gewinn, Cashflow und eine saubere Bilanz",
    },
    "8": {
      title: "Heiße Tipps und Hype meiden",
      oneLiner: "Wenn alle davon wissen, ist es zu spät",
    },
    "9": {
      title: "Überdiversifikation hinterfragen",
      oneLiner: "Mehr besitzen heißt nicht besser besitzen",
    },
    "10": {
      title: "Die beste Aktie kann schon in deinem Depot liegen",
      oneLiner: "Prüfe deine Gewinner, bevor du Neues jagst",
    },
  },
};

/** English mirror. Other locales stub this block. */
export const INVESTING_PRINCIPLES_EN: InvestingPrinciplesCopy = {
  sheetTitle: "Principles of long-term investing",
  sheetSubtitle: "After Peter Lynch",
  entryLink: "Investing principles",
  entryHint: "Ten rules for the long horizon",
  closeAria: "Close",
  credit:
    "Historical source only: Fidelity Magellan Fund under Peter Lynch, 1977–1990, 29.2% annualised — not Westara Software performance. Past performance is not a reliable indicator of future results. Not investment advice.",
  creditShort:
    "Historical source: Magellan Fund (Lynch / Fidelity), 1977–1990, 29.2% p.a. · not Westara · not a forecast · not investment advice.",
  disclaimer: "Not a bank. No investment, tax, or legal advice.",
  rules: {
    "1": {
      title: "Invest in what you know",
      oneLiner: "Your best ideas come from your own life",
    },
    "2": {
      title: "Do your homework",
      oneLiner: "Facts beat forecasts every time",
    },
    "3": {
      title: "Look for the story",
      oneLiner: "Understand why this company will win",
    },
    "4": {
      title: "Ignore market predictions",
      oneLiner: "Nobody knows where the market is going",
    },
    "5": {
      title: "Invest for the long term",
      oneLiner: "Time is the compounder's greatest ally",
    },
    "6": {
      title: "Know what type of stock you own",
      oneLiner: "Each category demands a different strategy",
    },
    "7": {
      title: "Buy companies with strong fundamentals",
      oneLiner: "Earnings, cash flow, and a clean balance sheet",
    },
    "8": {
      title: "Avoid hot tips and hype",
      oneLiner: "If everyone knows about it, it's too late",
    },
    "9": {
      title: "Be skeptical of over-diversification",
      oneLiner: "Owning more does not mean owning better",
    },
    "10": {
      title: "The best stock may be one you own",
      oneLiner: "Revisit your winners before chasing new ones",
    },
  },
};
