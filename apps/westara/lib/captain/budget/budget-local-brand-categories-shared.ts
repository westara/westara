/**
 * Shop names that lock a category on the first import.
 * The importer and the Ops Category locks page both read this list.
 * A hit is final. Grok does not override it.
 *
 * A needle matches a whole token only. Letters inside a longer word
 * do not lock. A common word or a surname is not a shop, so it stays
 * off this list and the line stays open.
 *
 * Order is the match order. An earlier needle wins when a line
 * could fit two categories. Patterns run on the lowercase line and
 * on a German umlaut fold (ä → ae). Other accents stay, so Café
 * does not match Cafe.
 */

export type LocalBrandNeedle = {
  category: string;
  /** Ops label. Not a regular expression. */
  label: string;
  pattern: RegExp;
};

export type LocalBrandMatch = {
  category: string;
  label: string;
};

export type LocalBrandCatalogGroup = {
  category: string;
  labels: readonly string[];
};

function needle(
  category: string,
  label: string,
  source: string,
): LocalBrandNeedle {
  return { category, label, pattern: new RegExp(source, "i") };
}

/** Whole token. A match inside a longer word is not a shop. */
function shop(source: string): string {
  return `\\b(?:${source})\\b`;
}

/**
 * Distinctive shop names only. The same list runs for every household
 * in every country, so a needle has to be a brand, not a trade, a
 * two-letter token, or one local shop.
 * Surnames and common words (Netto, Penny, Müller, Golf, Kirche, dm, db, …)
 * are absent on purpose.
 */
const LOCAL_BRAND_NEEDLES: readonly LocalBrandNeedle[] = [
  needle("Groceries", "REWE", shop("rewe")),
  needle("Groceries", "Edeka", shop("edeka")),
  needle("Groceries", "Aldi", shop("aldi")),
  needle("Groceries", "Lidl", shop("lidl")),
  needle("Groceries", "Kaufland", shop("kaufland")),
  needle("Groceries", "Grocery", shop("grocery")),
  needle("Groceries", "Bäcker", shop("bäcker|baecker")),
  needle("Groceries", "Brötchen", shop("brötchen|broetchen")),
  needle("Groceries", "Brot", shop("brot")),
  needle("Restaurants", "Bistro", shop("bistro")),
  needle("Restaurants", "Ristorante", shop("ristorante")),
  needle("Restaurants", "Espresso", shop("espresso")),
  needle("Restaurants", "Restaurant", shop("restaurant")),
  needle("Restaurants", "Starbucks", shop("starbucks")),
  needle("Restaurants", "Coffee", shop("coffee")),
  needle("Restaurants", "Cafe", shop("cafe")),
  needle("Transport", "Shell", shop("shell")),
  needle("Transport", "Aral", shop("aral")),
  needle("Transport", "Tamoil", shop("tamoil")),
  needle("Transport", "Hessol", shop("hessol")),
  needle("Transport", "Esso", shop("esso")),
  needle("Transport", "Agip", shop("agip")),
  needle("Transport", "OMV", shop("omv")),
  needle("Transport", "TotalEnergies", shop("totalenergies")),
  needle("Transport", "Tank", shop("tank")),
  needle("Transport", "Tankstelle", shop("tankstelle")),
  needle("Transport", "Deutsche Bahn", shop("deutsche bahn")),
  needle("Transport", "Bahncard", shop("bahncard")),
  needle("Transport", "DB Vertrieb", shop("db vertrieb")),
  needle("Transport", "DB Fernverkehr", shop("db fernverkehr")),
  needle("Transport", "Bahn", shop("bahn")),
  needle("Transport", "Uber", shop("uber")),
  needle("Transport", "Transport", shop("transport")),
  needle("Transport", "Autowasch", shop("autowasch")),
  needle("Utilities", "Mainova", shop("mainova")),
  needle("Utilities", "ARD", shop("ard")),
  needle("Utilities", "ZDF", shop("zdf")),
  needle("Utilities", "E.ON", shop("e\\.?on")),
  needle("Utilities", "EnBW", shop("enbw")),
  needle("Utilities", "Vattenfall", shop("vattenfall")),
  needle("Utilities", "Yello", shop("yello")),
  needle("Utilities", "Naturstrom", shop("naturstrom")),
  needle("Utilities", "SÜWAG", shop("süwag|suewag")),
  needle("Utilities", "RWE", shop("rwe")),
  needle("Utilities", "Strom", shop("strom")),
  needle("Utilities", "Gas", shop("erdgas|gas")),
  needle("Utilities", "Wasser", shop("wasser")),
  needle("Subscriptions", "Telekom", shop("telekom")),
  needle("Subscriptions", "Congstar", shop("congstar")),
  needle("Subscriptions", "Spotify", shop("spotify")),
  needle("Subscriptions", "Netflix", shop("netflix")),
  needle("Subscriptions", "Abo", shop("abo")),
  needle("Subscriptions", "Mitgliedsbeitrag", shop("mitgliedsbeitrag")),
  needle("Childcare & School", "Schulgeld", shop("schulgeld")),
  needle("Childcare & School", "Schule", shop("schule")),
  needle("Childcare & School", "Kita", shop("kita")),
  needle("Childcare & School", "Kindergarten", shop("kindergarten")),
  needle("Insurance", "LVM", shop("lvm")),
  needle("Insurance", "Kraftfahrt", shop("kraftfahrt")),
  needle("Insurance", "KFZ-Versicherung", shop("kfz-versicherung")),
  needle("Health & Medical", "DAK", shop("dak-gesundheit")),
  needle("Health & Medical", "Apotheke", shop("apotheke")),
  needle("Health & Medical", "Pharm", shop("pharma?")),
  needle("Health & Medical", "Medical", shop("medical")),
  needle("Health & Medical", "Doctor", shop("doctor")),
  needle("Health & Medical", "Arzt", shop("arzt")),
  // After the pharmacy, so "Apotheke & Drogerie" stays medical.
  needle(
    "Personal Care",
    "dm-drogerie",
    shop("dm[- ]?drogerie(?:[- ]?markt)?"),
  ),
  needle("Personal Care", "Drogerie", shop("drogerie(?:markt)?")),
  needle("Personal Care", "Rossmann", shop("rossmann")),
  needle("Personal Care", "Parfümerie", shop("parfümerie|parfuemerie")),
  // Douglas alone is also a name.
  needle(
    "Personal Care",
    "Douglas",
    shop("douglas(?:\\.de| (?:gmbh|cosmetics|filiale|\\d+))"),
  ),
  needle("Personal Care", "Sephora", shop("sephora")),
  needle("Personal Care", "Rituals", shop("rituals")),
  needle("Personal Care", "Friseur", shop("friseur(?:salon)?|frisör|frisoer")),
  needle("Personal Care", "Barbershop", shop("barber ?shop")),
  needle("Rent", "Miete", shop("miete")),
  needle("Rent", "Landlord", shop("landlord")),
  needle("Rent", "Wohnung", shop("wohnung")),
  needle("Donations", "World Vision", shop("world vision")),
  needle("Donations", "Libertär", shop("libertär|libertaer")),
  needle("Donations", "Spende", shop("spende")),
  needle("Donations", "Donation", shop("donation")),
  needle("Entertainment & Sport", "Cinema", shop("cinema")),
  needle("Entertainment & Sport", "Entertain", shop("entertain")),
  needle("Entertainment & Sport", "Golfplatz", shop("golfplatz")),
  needle("Home & Repairs", "Toom", shop("toom")),
  needle("Home & Repairs", "Bauhaus", shop("bauhaus")),
  needle("Home & Repairs", "OBI", shop("obi")),
  needle("Home & Repairs", "Hornbach", shop("hornbach")),
  needle("Home & Repairs", "Baumarkt", shop("baumarkt")),
  needle("Fees", "Kontoführung", shop("kontoführung|kontofuehrung")),
  needle("Fees", "Gebühr", shop("gebühr|gebuehr")),
  needle("Fees", "Entgelt", shop("entgelt")),
  needle("Traveling", "Hotel", shop("hotel")),
  needle("Traveling", "Airline", shop("airline")),
  needle("Traveling", "Lufthansa", shop("lufthansa")),
  needle("Traveling", "Booking.com", shop("booking\\.com")),
  needle("Traveling", "Expedia", shop("expedia")),
  needle("Traveling", "Urlaub", shop("urlaub")),
  needle("Traveling", "Reise", shop("reise")),
  needle("Groceries", "tegut", "\\btegut\\b"),
  needle("Groceries", "Alnatura", "\\balnatura\\b"),
  needle("Groceries", "nahkauf", "\\bnahkauf\\b"),
  needle("Groceries", "Famila", "\\bfamila\\b"),
  needle("Groceries", "Feneberg", "\\bfeneberg\\b"),
  needle("Groceries", "Marktkauf", "\\bmarktkauf\\b"),
  needle("Groceries", "Norma", "\\bnorma\\b"),
  needle("Subscriptions", "DAZN", "\\bdazn\\b"),
  needle(
    "Subscriptions",
    "Disney+",
    "\\bdisney\\s*\\+|\\bdisney\\s+plus\\b|\\bdisneyplus\\b",
  ),
  needle("Subscriptions", "Audible", "\\baudible\\b"),
  needle("Subscriptions", "Adobe", "\\badobe\\b"),
  needle("Subscriptions", "Vodafone", "\\bvodafone\\b"),
  needle("Subscriptions", "O2", "\\bo2\\b"),
  needle("Subscriptions", "freenet", "\\bfreenet\\b"),
  needle("Subscriptions", "Dropbox", "\\bdropbox\\b"),
  needle("Subscriptions", "1&1", "\\b1\\s*(?:&|und)\\s*1\\b"),
  needle("Home & Repairs", "Hagebau", "\\bhagebau\\b"),
  needle("Health & Medical", "DocMorris", "\\bdocmorris\\b"),
  needle("Health & Medical", "Medpex", "\\bmedpex\\b"),
  needle("Entertainment & Sport", "Cineplex", "\\bcineplex\\b"),
  needle("Entertainment & Sport", "McFit", "\\bmc\\s*fit\\b"),
  needle("Entertainment & Sport", "FitX", "\\bfitx\\b"),
  // Not "spa" alone: "Enel SpA" is a company form.
  needle("Personal Care", "Day Spa", shop("day[- ]?spa")),
];

/** ä/ö/ü/ß only. é and other accents stay, so Café does not match Cafe. */
function foldGermanUmlauts(value: string): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss");
}

function matchTexts(description: string): string[] {
  const raw = description.normalize("NFC").toLowerCase();
  const folded = foldGermanUmlauts(description);
  return raw === folded ? [raw] : [raw, folded];
}

/** Needle that locks this line, or null when the import should leave it open. */
export function localBrandMatch(
  description: string | null | undefined,
): LocalBrandMatch | null {
  const value = description?.trim();
  if (!value) return null;
  const texts = matchTexts(value);
  for (const item of LOCAL_BRAND_NEEDLES) {
    for (const text of texts) {
      if (item.pattern.test(text)) {
        return { category: item.category, label: item.label };
      }
    }
  }
  return null;
}

/** Category when a catalog needle matches. Null leaves the row leftover. */
export function localBrandCategory(
  description: string | null | undefined,
): string | null {
  return localBrandMatch(description)?.category ?? null;
}

/** Catalog grouped for Ops. Match order inside a category follows the importer. */
export function localBrandCatalog(): readonly LocalBrandCatalogGroup[] {
  const groups: { category: string; labels: string[] }[] = [];
  const byCategory = new Map<string, string[]>();
  for (const item of LOCAL_BRAND_NEEDLES) {
    let labels = byCategory.get(item.category);
    if (!labels) {
      labels = [];
      byCategory.set(item.category, labels);
      groups.push({ category: item.category, labels });
    }
    if (!labels.includes(item.label)) labels.push(item.label);
  }
  return groups.map((group) => ({
    category: group.category,
    labels: [...group.labels],
  }));
}

export function localBrandNeedleCount(): number {
  return localBrandCatalog().reduce(
    (sum, group) => sum + group.labels.length,
    0,
  );
}
