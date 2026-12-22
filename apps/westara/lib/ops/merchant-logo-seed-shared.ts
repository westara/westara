/**
 * Suggested shops for Merchant marks. Static only — nothing here is written
 * until an operator pins or rejects a row.
 */

import { isMerchantCategoryLock } from "@/lib/captain/merchants/merchant-category-lock-shared";
import {
  merchantLogoExtraPinPhrase,
  merchantLogoPhraseFromDomain,
  merchantLogoPinDomain,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { CAPTAIN_LOCALES, type CaptainLocale } from "@/lib/i18n/config";

export type MerchantLogoSeedLocale = "shared" | CaptainLocale;

export type MerchantLogoSeed = {
  id: string;
  name: string;
  domain: string;
  category: string;
  locale: MerchantLogoSeedLocale;
  /** Stored only after the domain pin succeeds. */
  phrases: readonly string[];
};

export type MerchantLogoSeedLogo = "confirmed" | "unconfirmed" | "unchecked";

/** Logo.dev calls per Check click. The rest stay unchecked until the next click. */
export const MERCHANT_LOGO_SEED_PROBE_LIMIT = 8;

const SEED_TAB_LABEL: Record<CaptainLocale, string> = {
  en: "EN · UK",
  de: "DE",
  es: "ES",
  fr: "FR",
  it: "IT",
  pt: "PT",
  nl: "NL",
  da: "DA",
  pl: "PL",
  el: "EL",
  ru: "RU",
};

export const MERCHANT_LOGO_SEED_TABS: readonly {
  id: CaptainLocale;
  label: string;
}[] = CAPTAIN_LOCALES.map((id) => ({ id, label: SEED_TAB_LABEL[id] }));

type SeedSpec = {
  locale: MerchantLogoSeedLocale;
  name: string;
  domain: string;
  category: string;
  phrases?: readonly string[];
};

function seed(spec: SeedSpec): MerchantLogoSeed {
  const domain = merchantLogoPinDomain(spec.domain) ?? spec.domain.trim();
  return {
    id: `${spec.locale}:${domain}`,
    name: spec.name,
    domain,
    category: spec.category,
    locale: spec.locale,
    phrases: spec.phrases ?? [],
  };
}

const SEED_SPECS: readonly SeedSpec[] = [
  {
    locale: "shared",
    name: "Netflix",
    domain: "netflix.com",
    category: "Subscriptions",
  },
  {
    locale: "shared",
    name: "Spotify",
    domain: "spotify.com",
    category: "Subscriptions",
  },
  {
    locale: "shared",
    name: "Amazon",
    domain: "amazon.com",
    category: "Clothing",
    phrases: ["amzn"],
  },
  {
    locale: "shared",
    name: "Apple",
    domain: "apple.com",
    category: "Subscriptions",
  },
  {
    locale: "shared",
    name: "Google",
    domain: "google.com",
    category: "Subscriptions",
  },
  {
    locale: "shared",
    name: "McDonald's",
    domain: "mcdonalds.com",
    category: "Restaurants",
    phrases: ["mc donalds"],
  },
  {
    locale: "shared",
    name: "Burger King",
    domain: "burgerking.com",
    category: "Restaurants",
    phrases: ["burger king"],
  },
  {
    locale: "shared",
    name: "Starbucks",
    domain: "starbucks.com",
    category: "Restaurants",
  },
  {
    locale: "shared",
    name: "IKEA",
    domain: "ikea.com",
    category: "Home & Repairs",
  },
  {
    locale: "shared",
    name: "Shell",
    domain: "shell.com",
    category: "Transport",
  },
  { locale: "shared", name: "BP", domain: "bp.com", category: "Transport" },
  {
    locale: "shared",
    name: "TotalEnergies",
    domain: "totalenergies.com",
    category: "Transport",
    phrases: ["total energies"],
  },
  { locale: "shared", name: "Uber", domain: "uber.com", category: "Transport" },
  { locale: "shared", name: "Bolt", domain: "bolt.eu", category: "Transport" },
  {
    locale: "shared",
    name: "Booking.com",
    domain: "booking.com",
    category: "Traveling",
  },
  {
    locale: "shared",
    name: "Airbnb",
    domain: "airbnb.com",
    category: "Traveling",
  },
  { locale: "shared", name: "PayPal", domain: "paypal.com", category: "Fees" },
  { locale: "shared", name: "Klarna", domain: "klarna.com", category: "Fees" },
  {
    locale: "shared",
    name: "Zalando",
    domain: "zalando.com",
    category: "Clothing",
  },
  { locale: "shared", name: "H&M", domain: "hm.com", category: "Clothing" },
  { locale: "shared", name: "Zara", domain: "zara.com", category: "Clothing" },
  {
    locale: "shared",
    name: "MediaMarkt",
    domain: "mediamarkt.de",
    category: "Home & Repairs",
    phrases: ["media markt"],
  },
  {
    locale: "shared",
    name: "Saturn",
    domain: "saturn.de",
    category: "Home & Repairs",
  },
  {
    locale: "shared",
    name: "Disney+",
    domain: "disneyplus.com",
    category: "Subscriptions",
    phrases: ["disney plus"],
  },
  {
    locale: "shared",
    name: "YouTube Premium",
    domain: "youtube.com",
    category: "Subscriptions",
    phrases: ["youtube premium"],
  },
  {
    locale: "shared",
    name: "Deezer",
    domain: "deezer.com",
    category: "Subscriptions",
  },
  {
    locale: "shared",
    name: "Deliveroo",
    domain: "deliveroo.com",
    category: "Restaurants",
  },
  {
    locale: "shared",
    name: "Uber Eats",
    domain: "ubereats.com",
    category: "Restaurants",
    phrases: ["uber eats"],
  },
  {
    locale: "shared",
    name: "Domino's",
    domain: "dominos.com",
    category: "Restaurants",
  },
  {
    locale: "shared",
    name: "Subway",
    domain: "subway.com",
    category: "Restaurants",
  },
  { locale: "shared", name: "KFC", domain: "kfc.com", category: "Restaurants" },
  {
    locale: "shared",
    name: "C&A",
    domain: "c-and-a.com",
    category: "Clothing",
    phrases: ["c and a"],
  },
  {
    locale: "shared",
    name: "Decathlon",
    domain: "decathlon.com",
    category: "Clothing",
  },
  {
    locale: "shared",
    name: "Obi",
    domain: "obi.com",
    category: "Home & Repairs",
  },
  {
    locale: "shared",
    name: "Bauhaus",
    domain: "bauhaus.info",
    category: "Home & Repairs",
  },
  {
    locale: "shared",
    name: "Hornbach",
    domain: "hornbach.de",
    category: "Home & Repairs",
  },

  { locale: "da", name: "Netto", domain: "netto.dk", category: "Groceries" },
  { locale: "da", name: "Føtex", domain: "foetex.dk", category: "Groceries" },
  { locale: "da", name: "Bilka", domain: "bilka.dk", category: "Groceries" },
  { locale: "da", name: "Lidl", domain: "lidl.dk", category: "Groceries" },
  { locale: "da", name: "DSB", domain: "dsb.dk", category: "Transport" },
  {
    locale: "da",
    name: "Rejsekort",
    domain: "rejsekort.dk",
    category: "Transport",
  },
  { locale: "da", name: "Meny", domain: "meny.dk", category: "Groceries" },
  {
    locale: "da",
    name: "Rema 1000",
    domain: "rema1000.dk",
    category: "Groceries",
  },
  { locale: "da", name: "Coop", domain: "coop.dk", category: "Groceries" },
  {
    locale: "da",
    name: "Circle K",
    domain: "circlek.dk",
    category: "Transport",
    phrases: ["circle k"],
  },
  {
    locale: "da",
    name: "YouSee",
    domain: "yousee.dk",
    category: "Utilities",
    phrases: ["tdc"],
  },

  { locale: "de", name: "REWE", domain: "rewe.de", category: "Groceries" },
  { locale: "de", name: "Edeka", domain: "edeka.de", category: "Groceries" },
  { locale: "de", name: "Aldi", domain: "aldi.de", category: "Groceries" },
  { locale: "de", name: "Lidl", domain: "lidl.de", category: "Groceries" },
  { locale: "de", name: "Penny", domain: "penny.de", category: "Groceries" },
  { locale: "de", name: "Netto", domain: "netto.de", category: "Groceries" },
  {
    locale: "de",
    name: "Kaufland",
    domain: "kaufland.de",
    category: "Groceries",
  },
  {
    locale: "de",
    name: "Deutsche Bahn",
    domain: "bahn.de",
    category: "Transport",
    phrases: ["deutsche bahn"],
  },
  { locale: "de", name: "Aral", domain: "aral.de", category: "Transport" },
  { locale: "de", name: "Esso", domain: "esso.de", category: "Transport" },
  {
    locale: "de",
    name: "Telekom",
    domain: "telekom.de",
    category: "Utilities",
  },
  {
    locale: "de",
    name: "Vodafone",
    domain: "vodafone.de",
    category: "Utilities",
  },
  { locale: "de", name: "O2", domain: "o2.de", category: "Utilities" },
  { locale: "de", name: "Zalando", domain: "zalando.de", category: "Clothing" },
  { locale: "de", name: "Otto", domain: "otto.de", category: "Clothing" },
  { locale: "de", name: "dm", domain: "dm.de", category: "Health & Medical" },
  {
    locale: "de",
    name: "Rossmann",
    domain: "rossmann.de",
    category: "Health & Medical",
  },
  { locale: "de", name: "Norma", domain: "norma.de", category: "Groceries" },
  { locale: "de", name: "Tegut", domain: "tegut.com", category: "Groceries" },
  { locale: "de", name: "Globus", domain: "globus.de", category: "Groceries" },
  { locale: "de", name: "Famila", domain: "famila.de", category: "Groceries" },
  {
    locale: "de",
    name: "Marktkauf",
    domain: "marktkauf.de",
    category: "Groceries",
  },
  { locale: "de", name: "Hit", domain: "hit.de", category: "Groceries" },
  {
    locale: "de",
    name: "Alnatura",
    domain: "alnatura.de",
    category: "Groceries",
  },
  {
    locale: "de",
    name: "Müller",
    domain: "mueller.de",
    category: "Health & Medical",
  },
  { locale: "de", name: "Jet", domain: "jet.de", category: "Transport" },
  { locale: "de", name: "Star", domain: "star.de", category: "Transport" },
  { locale: "de", name: "Total", domain: "total.de", category: "Transport" },
  {
    locale: "de",
    name: "Flixbus",
    domain: "flixbus.de",
    category: "Transport",
  },
  { locale: "de", name: "ADAC", domain: "adac.de", category: "Transport" },
  { locale: "de", name: "1&1", domain: "1und1.de", category: "Utilities" },
  {
    locale: "de",
    name: "Congstar",
    domain: "congstar.de",
    category: "Utilities",
  },
  { locale: "de", name: "E.ON", domain: "eon.de", category: "Utilities" },
  { locale: "de", name: "EnBW", domain: "enbw.com", category: "Utilities" },
  {
    locale: "de",
    name: "Vattenfall",
    domain: "vattenfall.de",
    category: "Utilities",
  },
  {
    locale: "de",
    name: "Lieferando",
    domain: "lieferando.de",
    category: "Restaurants",
  },
  {
    locale: "de",
    name: "About You",
    domain: "aboutyou.de",
    category: "Clothing",
    phrases: ["about you"],
  },
  { locale: "de", name: "Bonprix", domain: "bonprix.de", category: "Clothing" },
  {
    locale: "de",
    name: "Conrad",
    domain: "conrad.de",
    category: "Home & Repairs",
  },
  {
    locale: "de",
    name: "Cyberport",
    domain: "cyberport.de",
    category: "Home & Repairs",
  },
  { locale: "de", name: "Toom", domain: "toom.de", category: "Home & Repairs" },

  {
    locale: "el",
    name: "Sklavenitis",
    domain: "sklavenitis.gr",
    category: "Groceries",
  },
  {
    locale: "el",
    name: "AB Vassilopoulos",
    domain: "ab.gr",
    category: "Groceries",
    phrases: ["ab vassilopoulos"],
  },
  { locale: "el", name: "Lidl", domain: "lidl.gr", category: "Groceries" },
  {
    locale: "el",
    name: "Masoutis",
    domain: "masoutis.gr",
    category: "Groceries",
  },
  { locale: "el", name: "OASA", domain: "oasa.gr", category: "Transport" },
  {
    locale: "el",
    name: "MyMarket",
    domain: "mymarket.gr",
    category: "Groceries",
    phrases: ["my market"],
  },
  { locale: "el", name: "Metro", domain: "metro.gr", category: "Groceries" },

  { locale: "en", name: "Tesco", domain: "tesco.com", category: "Groceries" },
  {
    locale: "en",
    name: "Sainsbury's",
    domain: "sainsburys.co.uk",
    category: "Groceries",
  },
  { locale: "en", name: "Asda", domain: "asda.com", category: "Groceries" },
  { locale: "en", name: "Aldi", domain: "aldi.co.uk", category: "Groceries" },
  { locale: "en", name: "Lidl", domain: "lidl.co.uk", category: "Groceries" },
  {
    locale: "en",
    name: "Morrisons",
    domain: "morrisons.com",
    category: "Groceries",
  },
  {
    locale: "en",
    name: "Waitrose",
    domain: "waitrose.com",
    category: "Groceries",
  },
  {
    locale: "en",
    name: "Trainline",
    domain: "thetrainline.com",
    category: "Transport",
    phrases: ["trainline"],
  },
  { locale: "en", name: "TfL", domain: "tfl.gov.uk", category: "Transport" },
  {
    locale: "en",
    name: "Boots",
    domain: "boots.com",
    category: "Health & Medical",
  },
  {
    locale: "en",
    name: "Iceland",
    domain: "iceland.co.uk",
    category: "Groceries",
  },
  {
    locale: "en",
    name: "Home Bargains",
    domain: "homebargains.co.uk",
    category: "Groceries",
    phrases: ["home bargains"],
  },
  {
    locale: "en",
    name: "Argos",
    domain: "argos.co.uk",
    category: "Home & Repairs",
  },
  {
    locale: "en",
    name: "B&Q",
    domain: "diy.com",
    category: "Home & Repairs",
    phrases: ["bq"],
  },
  { locale: "en", name: "Shell", domain: "shell.co.uk", category: "Transport" },
  { locale: "en", name: "Three", domain: "three.co.uk", category: "Utilities" },
  { locale: "en", name: "EE", domain: "ee.co.uk", category: "Utilities" },
  {
    locale: "en",
    name: "Vodafone",
    domain: "vodafone.co.uk",
    category: "Utilities",
  },
  {
    locale: "en",
    name: "Superdrug",
    domain: "superdrug.com",
    category: "Health & Medical",
  },

  {
    locale: "es",
    name: "Mercadona",
    domain: "mercadona.es",
    category: "Groceries",
  },
  {
    locale: "es",
    name: "Carrefour",
    domain: "carrefour.es",
    category: "Groceries",
  },
  { locale: "es", name: "Dia", domain: "dia.es", category: "Groceries" },
  { locale: "es", name: "Lidl", domain: "lidl.es", category: "Groceries" },
  { locale: "es", name: "Eroski", domain: "eroski.es", category: "Groceries" },
  { locale: "es", name: "Renfe", domain: "renfe.com", category: "Transport" },
  {
    locale: "es",
    name: "El Corte Inglés",
    domain: "elcorteingles.es",
    category: "Clothing",
    phrases: ["el corte ingles"],
  },
  {
    locale: "es",
    name: "Alcampo",
    domain: "alcampo.es",
    category: "Groceries",
  },
  { locale: "es", name: "Consum", domain: "consum.es", category: "Groceries" },
  {
    locale: "es",
    name: "Bon Preu",
    domain: "bonpreu.es",
    category: "Groceries",
    phrases: ["bon preu"],
  },
  { locale: "es", name: "Repsol", domain: "repsol.com", category: "Transport" },
  { locale: "es", name: "Cepsa", domain: "cepsa.com", category: "Transport" },
  {
    locale: "es",
    name: "Movistar",
    domain: "movistar.es",
    category: "Utilities",
  },
  { locale: "es", name: "Orange", domain: "orange.es", category: "Utilities" },
  {
    locale: "es",
    name: "Vodafone",
    domain: "vodafone.es",
    category: "Utilities",
  },

  {
    locale: "fr",
    name: "Carrefour",
    domain: "carrefour.fr",
    category: "Groceries",
  },
  {
    locale: "fr",
    name: "E.Leclerc",
    domain: "e.leclerc",
    category: "Groceries",
  },
  { locale: "fr", name: "Auchan", domain: "auchan.fr", category: "Groceries" },
  {
    locale: "fr",
    name: "Intermarché",
    domain: "intermarche.com",
    category: "Groceries",
  },
  { locale: "fr", name: "Lidl", domain: "lidl.fr", category: "Groceries" },
  {
    locale: "fr",
    name: "Super U",
    domain: "superu.fr",
    category: "Groceries",
    phrases: ["super u"],
  },
  { locale: "fr", name: "SNCF", domain: "sncf.com", category: "Transport" },
  { locale: "fr", name: "RATP", domain: "ratp.fr", category: "Transport" },
  { locale: "fr", name: "Total", domain: "total.fr", category: "Transport" },
  {
    locale: "fr",
    name: "Monoprix",
    domain: "monoprix.fr",
    category: "Groceries",
  },
  {
    locale: "fr",
    name: "Franprix",
    domain: "franprix.fr",
    category: "Groceries",
  },
  { locale: "fr", name: "Casino", domain: "casino.fr", category: "Groceries" },
  {
    locale: "fr",
    name: "TotalEnergies",
    domain: "totalenergies.fr",
    category: "Transport",
  },
  { locale: "fr", name: "Orange", domain: "orange.fr", category: "Utilities" },
  { locale: "fr", name: "SFR", domain: "sfr.fr", category: "Utilities" },
  {
    locale: "fr",
    name: "Bouygues",
    domain: "bouyguestelecom.fr",
    category: "Utilities",
    phrases: ["bouygues"],
  },
  {
    locale: "fr",
    name: "Decathlon",
    domain: "decathlon.fr",
    category: "Clothing",
  },

  {
    locale: "it",
    name: "Esselunga",
    domain: "esselunga.it",
    category: "Groceries",
  },
  { locale: "it", name: "Coop", domain: "coop.it", category: "Groceries" },
  { locale: "it", name: "Conad", domain: "conad.it", category: "Groceries" },
  {
    locale: "it",
    name: "Eurospin",
    domain: "eurospin.it",
    category: "Groceries",
  },
  { locale: "it", name: "Lidl", domain: "lidl.it", category: "Groceries" },
  {
    locale: "it",
    name: "Trenitalia",
    domain: "trenitalia.com",
    category: "Transport",
  },
  {
    locale: "it",
    name: "Italo",
    domain: "italotreno.it",
    category: "Transport",
    phrases: ["italo"],
  },
  { locale: "it", name: "MD", domain: "md.it", category: "Groceries" },
  { locale: "it", name: "Pam", domain: "pam.it", category: "Groceries" },
  {
    locale: "it",
    name: "Carrefour",
    domain: "carrefour.it",
    category: "Groceries",
  },
  { locale: "it", name: "Eni", domain: "eni.com", category: "Transport" },
  { locale: "it", name: "Q8", domain: "q8.it", category: "Transport" },
  { locale: "it", name: "TIM", domain: "tim.it", category: "Utilities" },
  {
    locale: "it",
    name: "Vodafone",
    domain: "vodafone.it",
    category: "Utilities",
  },
  {
    locale: "it",
    name: "WindTre",
    domain: "windtre.it",
    category: "Utilities",
  },

  {
    locale: "nl",
    name: "Albert Heijn",
    domain: "ah.nl",
    category: "Groceries",
    phrases: ["albert heijn"],
  },
  { locale: "nl", name: "Jumbo", domain: "jumbo.com", category: "Groceries" },
  { locale: "nl", name: "Lidl", domain: "lidl.nl", category: "Groceries" },
  { locale: "nl", name: "Plus", domain: "plus.nl", category: "Groceries" },
  { locale: "nl", name: "NS", domain: "ns.nl", category: "Transport" },
  { locale: "nl", name: "HEMA", domain: "hema.nl", category: "Clothing" },
  { locale: "nl", name: "Dirk", domain: "dirk.nl", category: "Groceries" },
  { locale: "nl", name: "Aldi", domain: "aldi.nl", category: "Groceries" },
  { locale: "nl", name: "Shell", domain: "shell.nl", category: "Transport" },
  { locale: "nl", name: "BP", domain: "bp.nl", category: "Transport" },
  { locale: "nl", name: "KPN", domain: "kpn.com", category: "Utilities" },
  {
    locale: "nl",
    name: "T-Mobile",
    domain: "t-mobile.nl",
    category: "Utilities",
    phrases: ["t mobile"],
  },
  {
    locale: "nl",
    name: "Ziggo",
    domain: "ziggo.nl",
    category: "Utilities",
    phrases: ["vodafone ziggo"],
  },
  {
    locale: "nl",
    name: "Etos",
    domain: "etos.nl",
    category: "Health & Medical",
  },
  {
    locale: "nl",
    name: "Kruidvat",
    domain: "kruidvat.nl",
    category: "Health & Medical",
  },

  {
    locale: "pl",
    name: "Biedronka",
    domain: "biedronka.pl",
    category: "Groceries",
  },
  { locale: "pl", name: "Lidl", domain: "lidl.pl", category: "Groceries" },
  { locale: "pl", name: "Auchan", domain: "auchan.pl", category: "Groceries" },
  {
    locale: "pl",
    name: "Kaufland",
    domain: "kaufland.pl",
    category: "Groceries",
  },
  { locale: "pl", name: "Dino", domain: "dino.pl", category: "Groceries" },
  { locale: "pl", name: "PKP", domain: "pkp.pl", category: "Transport" },
  {
    locale: "pl",
    name: "Rossmann",
    domain: "rossmann.pl",
    category: "Health & Medical",
  },
  { locale: "pl", name: "Żabka", domain: "zabka.pl", category: "Groceries" },
  {
    locale: "pl",
    name: "Stokrotka",
    domain: "stokrotka.pl",
    category: "Groceries",
  },
  { locale: "pl", name: "Orlen", domain: "orlen.pl", category: "Transport" },
  { locale: "pl", name: "Play", domain: "play.pl", category: "Utilities" },
  { locale: "pl", name: "Orange", domain: "orange.pl", category: "Utilities" },
  { locale: "pl", name: "Plus", domain: "plus.pl", category: "Utilities" },
  {
    locale: "pl",
    name: "Hebe",
    domain: "hebe.pl",
    category: "Health & Medical",
  },

  {
    locale: "pt",
    name: "Continente",
    domain: "continente.pt",
    category: "Groceries",
  },
  {
    locale: "pt",
    name: "Pingo Doce",
    domain: "pingodoce.pt",
    category: "Groceries",
    phrases: ["pingo doce"],
  },
  { locale: "pt", name: "Lidl", domain: "lidl.pt", category: "Groceries" },
  { locale: "pt", name: "Auchan", domain: "auchan.pt", category: "Groceries" },
  { locale: "pt", name: "CP", domain: "cp.pt", category: "Transport" },
  {
    locale: "pt",
    name: "Minipreço",
    domain: "minipreco.pt",
    category: "Groceries",
  },
  {
    locale: "pt",
    name: "Intermarché",
    domain: "intermarche.pt",
    category: "Groceries",
  },
  { locale: "pt", name: "Galp", domain: "galp.com", category: "Transport" },
  { locale: "pt", name: "Repsol", domain: "repsol.com", category: "Transport" },
  { locale: "pt", name: "Meo", domain: "meo.pt", category: "Utilities" },
  {
    locale: "pt",
    name: "Vodafone",
    domain: "vodafone.pt",
    category: "Utilities",
  },
  { locale: "pt", name: "NOS", domain: "nos.pt", category: "Utilities" },

  { locale: "ru", name: "Magnit", domain: "magnit.ru", category: "Groceries" },
  {
    locale: "ru",
    name: "Pyaterochka",
    domain: "pyaterochka.ru",
    category: "Groceries",
  },
  { locale: "ru", name: "Lenta", domain: "lenta.com", category: "Groceries" },
  {
    locale: "ru",
    name: "Perekrestok",
    domain: "perekrestok.ru",
    category: "Groceries",
  },
  { locale: "ru", name: "RZD", domain: "rzd.ru", category: "Transport" },
  { locale: "ru", name: "Dixy", domain: "dixy.ru", category: "Groceries" },
  { locale: "ru", name: "Verny", domain: "verny.ru", category: "Groceries" },
  { locale: "ru", name: "Lukoil", domain: "lukoil.ru", category: "Transport" },
  {
    locale: "ru",
    name: "Gazpromneft",
    domain: "gazprom-neft.ru",
    category: "Transport",
  },
  { locale: "ru", name: "MTS", domain: "mts.ru", category: "Utilities" },
  {
    locale: "ru",
    name: "Beeline",
    domain: "beeline.ru",
    category: "Utilities",
  },
  {
    locale: "ru",
    name: "MegaFon",
    domain: "megafon.ru",
    category: "Utilities",
  },
];

export const MERCHANT_LOGO_SEEDS: readonly MerchantLogoSeed[] =
  SEED_SPECS.map(seed);

export function merchantLogoSeedById(id: string): MerchantLogoSeed | null {
  return MERCHANT_LOGO_SEEDS.find((item) => item.id === id) ?? null;
}

/** Local chains first, then the shared international set. */
export function merchantLogoSeedsForLocale(locale: CaptainLocale): {
  local: MerchantLogoSeed[];
  shared: MerchantLogoSeed[];
} {
  return {
    local: MERCHANT_LOGO_SEEDS.filter((item) => item.locale === locale),
    shared: MERCHANT_LOGO_SEEDS.filter((item) => item.locale === "shared"),
  };
}

/** Host label a pin would store. Null when the first label is too short. */
export function merchantLogoSeedPinPhrase(domain: string): string | null {
  return merchantLogoPhraseFromDomain(domain);
}

/** Phrases worth storing after the domain pin. The host label is not repeated. */
export function merchantLogoSeedAliasPhrases(
  item: MerchantLogoSeed,
  domain: string,
): string[] {
  const out: string[] = [];
  for (const phrase of item.phrases) {
    const extra = merchantLogoExtraPinPhrase(phrase, domain);
    if (!extra || out.includes(extra)) continue;
    out.push(extra);
  }
  return out;
}

export function merchantLogoSeedCategoryAllowed(category: string): boolean {
  return isMerchantCategoryLock(category);
}

/**
 * A file (or a fresh etag) is confirmed. A miss is unconfirmed.
 * Skip means stop: budget, unset key, or Logo.dev is not ready.
 */
export function merchantLogoSeedProbeOutcome(
  result: "file" | "fresh" | "missing" | "skip",
): "confirmed" | "unconfirmed" | "halt" {
  if (result === "skip") return "halt";
  if (result === "missing") return "unconfirmed";
  return "confirmed";
}
