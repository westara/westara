/**
 * GDPR Art. 9 exclusions for automatic Übersicht facts (Legal guardrails §1, §3.6).
 *
 * A category that can reveal health, religion, politics, union membership or
 * sex life is never chosen as a fact — not in the template and never in a
 * model payload. Built-in categories are matched by their canonical value;
 * custom labels by stem lists for all 11 app locales, matched case- and
 * diacritics-insensitively (see `normalizeArt9Label`). Over-matching only
 * drops a fact, so the lists lean wide.
 */

/** Canonical built-in category values (`budget-categories-shared.ts`). */
export const ART9_BUILT_IN_CATEGORIES: readonly string[] = [
  "Health & Medical",
  "Donations",
];

/**
 * Lowercase, strip diacritics (ä→a, é→e, ś→s, Greek tonos, й→и) and fold the
 * letters NFD does not split (æ, ø, ß, œ, ł, đ, final ς).
 */
export function normalizeArt9Label(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/ß/g, "ss")
    .replace(/œ/g, "oe")
    .replace(/ł/g, "l")
    .replace(/đ/g, "d")
    .replace(/ς/g, "σ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Stems found anywhere in the normalised label. Written already normalised. */
const CONTAINS: readonly string[] = [
  // health · DE/EN
  "arzt",
  "aerzt",
  "apothek",
  "klinik",
  "krankenhaus",
  "therap",
  "psych",
  "zahn",
  "physio",
  "hospital",
  "clinic",
  "doctor",
  "dentist",
  "pharmac",
  "medic",
  "health",
  "gesundheit",
  "krankenpfleg",
  "altenpfleg",
  "hebamm",
  "kinderwunsch",
  "fertility",
  "midwife",
  "rehab",
  "medikament", // Medikamente, Medikamentenzuzahlung
  "medizin", // Medizin, medizinische Fußpflege (not hit by "medic")
  "arznei", // Arznei, Arzneimittel
  // Legal L-141: civil-service health subsidy, doctor titles, labs, specialists
  "beihilfe",
  "dr. med",
  "dr.med",
  "dr med",
  "dr. dent",
  "dr.dent",
  "dr dent",
  "radiolog",
  "gynakolog",
  "gynaekolog",
  "gynecolog",
  "patholog",
  "urolog", // also Neurologe
  "dermatolog",
  "kardiolog",
  "cardiolog",
  "onkolog",
  "oncolog",
  // health · Legal L-45: insurance, care, opticians, hearing, aids, alt. medicine
  "krankenkass", // Krankenkasse, Krankenkassenbeitrag
  "krankenversicher", // Krankenversicherung
  "krankenzusatz", // Krankenzusatzversicherung
  "barmer",
  // statutory and private insurers. Short codes stay whole words.
  "debeka",
  "knappschaft",
  "signal iduna",
  "signal-iduna",
  "signaliduna",
  "allianz private kranken", // not bare Allianz (motor / home)
  "axa kranken", // not bare AXA
  // further insurers. Short codes dkv and sbk are whole words.
  "barmenia",
  "hallesche",
  "continentale", // not Continental (tyres)
  "gothaer",
  "viactiv",
  "mhplus",
  "mh plus",
  "mh-plus",
  "optik", // Augenoptik, Optiker, Optik Müller
  "fielmann",
  "kontaktlins",
  "contact lens",
  "optician",
  "opticien", // fr/nl
  "optometr", // optometrist, optometría, optometria
  "heilprakt", // Heilpraktiker
  "heilpraxis",
  "naturopat", // naturopath, naturopathe, naturopata
  "homoopat", // Homöopath(ie), da homøopati
  "homoeopat",
  "homeopa", // homeopath, homéopathe, homeopata, nl homeopaat
  "osteopa", // osteopath, ostéopathe, osteopata, nl osteopaat
  "chiropra", // chiropractor, Chiropraktiker
  "quiropra", // es quiropráctico
  "akupunkt", // de/da/pl Akupunktur
  "acupunct", // en/fr/nl acupuncture, acupunctuur
  "acupunt", // es/it/pt acupuntura
  "logopad", // Logopäde, Logopädie
  "logopaed",
  "logoped", // es/it/pl logopeda
  "orthophon", // fr orthophoniste
  "horgerat", // Hörgerät
  "hoergeraet",
  "horakust", // Hörakustik(er)
  "hoerakust",
  "akustiker",
  "amplifon",
  "hearing aid",
  "audiolog",
  "audioprothes", // fr
  "audicien", // fr
  "hoorapparaat", // nl
  "horeapparat", // da høreapparat
  "audifono", // es audífono
  "apparecchio acustic", // it
  "apparecchi acustic",
  "aparelho auditivo", // pt
  "aparat sluchow", // pl aparat słuchowy
  "sanitatshaus", // Sanitätshaus
  "sanitaetshaus",
  "orthopad", // Orthopädie, Kieferorthopäde
  "orthopaed",
  "orthoped", // en/nl orthopedic
  "ortoped", // es/it/pl/pt ortopedia
  "ortopaed", // da ortopæd
  "tagespflege",
  "kurzzeitpflege",
  "verhinderungspflege",
  "intensivpflege",
  "nursing", // nursing home, nursing care
  "geriatr",
  "docmorris",
  // online pharmacies. "shop apotheke" already hits "apothek".
  "medpex",
  "aponeo",
  "sanicare",
  "mycare",
  "zur rose",
  "zur-rose",
  "zurrose",
  "apo-discounter",
  "apo discounter",
  "apodiscounter",
  "mediherz",
  "redcare",
  "shop-apotheke",
  "apotal",
  "apo-rot",
  "apo rot",
  "aporot",
  "odontolog", // es/pt odontología
  "odontoiatr", // it odontoiatra
  // health · other locales
  "salud", // es
  "saude", // pt saúde, plano de saúde
  "sanitaria", // it/es assicurazione sanitaria
  "sanitario", // it servizio sanitario
  "maladie", // fr assurance maladie
  "zorgverzeker", // nl zorgverzekering
  "verpleeg", // nl verpleeghuis
  "thuiszorg", // nl
  "sygeforsikring", // da
  "sygesikring", // da
  "sygehus", // da hospital
  "plejehjem", // da
  "hjemmepleje", // da
  "zdrow", // pl zdrowie, ubezpieczenie zdrowotne
  "dom opieki", // pl
  "pielegniar", // pl pielęgniarka
  "optyk", // pl
  "okulist", // pl/it/ru-translit
  "oculist", // it/en
  "ehpad", // fr
  "badante", // it
  "casa di riposo", // it
  "lar de idosos", // pt
  "медицин", // ru
  "здоров",
  "оптик",
  "слухов", // слуховой аппарат
  "ортопед",
  "гериатр",
  "сиделк",
  "гомеопат",
  "остеопат",
  "акупунктур",
  "υγει", // el health (υγεία)
  "οπτικοσ", // optician
  "ακουστικα βαρηκο", // hearing aids
  "ορθοπαιδ",
  "γηροκομ",
  "ομοιοπαθ",
  "farmac", // es/it/pt farmacia
  "terap", // es/it/pt terapia, pl terapia, da/nl fysioterapi
  "fysio", // nl/da
  "fizjoterap", // pl
  "psicolog", // es/it/pt
  "psiquiatr", // es/pt
  "psichiatr", // it
  "medecin", // fr
  "hopital", // fr
  "ospedale", // it
  "ziekenhuis", // nl
  "huisarts", // nl
  "tandarts", // nl
  "apotheek", // nl
  "kliniek", // nl
  "verloskund", // nl
  "apotek", // da
  "tandlaege", // da
  "laege", // da
  "jordemoder", // da
  "lekarz", // pl
  "apteka", // pl
  "szpital", // pl
  "dentysta", // pl
  "stomatolog", // pl, ru transliterated
  "polozn", // pl położna
  "lekarstw", // pl lekarstwa, ru transliterated
  "sage-femme", // fr
  "sage femme", // fr
  "infirmi", // fr
  "infermier", // it
  "enfermer", // es
  "ostetric", // it
  "matrona", // es
  "parteira", // pt
  "fertilid", // es/pt
  "врач", // ru
  "аптек",
  "больниц",
  "клиник",
  "стоматолог",
  "психолог",
  "психиатр",
  "терап",
  "акушер",
  "лекарств",
  "γιατρ", // el
  "φαρμακ",
  "νοσοκομ",
  "κλινικ",
  "οδοντιατρ",
  "ψυχολογ", // not ψυχαγωγία (entertainment)
  "ψυχιατρ",
  "ψυχοθεραπ",
  "θεραπ",
  // religion
  "kirche",
  "kirchgeld", // besonderes Kirchgeld (church levy)
  "parish",
  "diocese",
  "diozese", // Diözese
  "bistum",
  "kloster",
  "monaster",
  "franziskan",
  "benediktin",
  "jesuit",
  "kirchgem", // Kirchgemeinde, Kirchgemeindesteuer
  "kultussteuer", // church / Jewish community tax
  "kultusgem", // Israelitische Kultusgemeinde
  "pfarr", // Pfarrei, Pfarramt, Pfarrer
  "church",
  "moschee",
  "mosque",
  "synagog",
  "sinagog", // es/it/pt/pl
  "tempel",
  "temple",
  "religio",
  "caritas",
  "diakon",
  "islam",
  "jewish",
  "judisch",
  "juedisch",
  "iglesia", // es
  "mezquita", // es
  "parroquia", // es
  "eglise", // fr
  "mosquee", // fr
  "paroisse", // fr
  "chiesa", // it
  "moschea", // it
  "parrocchia", // it
  "kerk", // nl
  "moskee", // nl
  "moske", // da moské
  "kirke", // da
  "kosciol", // pl
  "meczet", // pl
  "parafia", // pl
  "igreja", // pt
  "mesquita", // pt
  "paroquia", // pt
  "церк", // ru
  "мечет",
  "синагог",
  "εκκλησ", // el
  "συναγωγ",
  "ενορι",
  // donations, politics, unions
  "spende",
  "donation",
  "charity",
  "partei",
  "politi",
  "gewerkschaft",
  "ig metall",
  "ig bce",
  "bundnis 90", // Bündnis 90/Die Grünen
  "bundnis90",
  "buendnis 90",
  "buendnis90",
  "donacion", // es
  "donativo", // es
  "caridad", // es
  "sindicat", // es
  "sindacat", // it
  "charite", // fr
  "syndicat", // fr
  "donazion", // it
  "beneficenza", // it
  "vakbond", // nl
  "donatie", // nl
  "goed doel", // nl
  "fagforening", // da
  "velgorenhed", // da
  "zwiazek zawodowy", // pl
  "darowizn", // pl
  "doacao", // pt
  "caridade", // pt
  "sindicato", // pt
  "профсоюз", // ru
  "пожертвован",
  "благотвор",
  "партия",
  "συνδικα", // el
  "φιλανθρωπ",
  // sex life / orientation
  "onlinedating", // compound; bare "dating" is word-start below
  "speeddating",
  "sexual",
  "sexshop",
  "queer",
  "lgbt",
  "лгбт",
  // Legal L-141: dating/adult brands, DNA / genetic-test providers, political foundations
  "onlyfans",
  "porno",
  "tinder",
  "bumble",
  "badoo",
  "lovoo",
  "parship",
  "elitepartner",
  "okcupid",
  "grindr",
  "feeld",
  "joyclub",
  "23andme",
  "23 and me",
  "myheritage",
  "ancestry",
  "gentest",
  "genetest",
  "genet",
  "livingdna",
  "familytreedna",
  "nebula genomics",
  "adenauer",
  "ebert-stiftung",
  "ebert stiftung",
  "friedrich-ebert",
  "friedrich ebert",
  "heinrich-boll",
  "heinrich boll",
  "heinrich-boell",
  "heinrich boell",
  "boll-stiftung",
  "boell-stiftung",
  "rosa-luxemburg",
  "rosa luxemburg",
  "luxemburg-stiftung",
  "naumann-stiftung",
  "friedrich-naumann",
  "friedrich naumann",
  "hanns-seidel",
  "hanns seidel",
  "seidel-stiftung",
  "desiderius",
  "zusatzversicherung",
  "igbce",
  "pornhub",
  "bordell",
  "brothel",
  "transgender",
  "politische stiftung",
  "parteistiftung",
  "political foundation",
  "freie wahler",
  "misereor",
  "gen-test",
  "dna-test",
  // Legal L-141: religious orders and charities that do not say "Kirche".
  "malteser",
  "johanniter",
  "kolping",
  "evangelisch",
  "katholisch",
  "catholic",
  "muslim",
];

/** Stems that must start a word (would hit ordinary words mid-word). */
const WORD_START: readonly string[] = [
  "praxis",
  "labor", // Labor, Laborwerte, laboratory — not mid-word (collaboration)
  "porn", // Pornhub; not "Sporn"
  "schwul",
  "erotik",
  "dating", // Dating app, Online-Dating; not Updating / Liquidating
  "reha",
  "pflege", // Pflege, Pflegeheim; not Körperpflege / Autopflege
  "dental", // Dental plan; not Accidental
  "dentair", // fr frais dentaires
];

/** Whole words only (short names, words that are also ordinary words). */
const WHOLE_WORD: readonly string[] = [
  // EN "party" only with a political qualifier (bare "Party" is a celebration)
  "political party",
  "political parties",
  "labour party",
  "labor party",
  "green party",
  "greens party",
  "conservative party",
  "democratic party",
  "republican party",
  "liberal party",
  "socialist party",
  "communist party",
  "pirate party",
  "party member",
  "party membership",
  "party dues",
  "sex", // not Sexta-feira
  "ver.di",
  "union",
  "mvz",
  "gew", // GEW
  "ngg",
  "evg",
  "dna",
  "lsvd",
  "verdi",
  "dgb",
  "cdu",
  "csu",
  "spd",
  "fdp",
  "afd",
  "grune",
  "gruene",
  "grunen", // Die Grünen
  "gruenen",
  "linke",
  "bsw",
  "pride",
  "csd",
  "ivf",
  "hiv",
  "partido", // es/pt
  "parti", // fr/da
  "partito", // it
  "partij", // nl
  "partia", // pl
  "κομμα", // el party
  "δωρεα", // el donation (not δωρεάν = free)
  "δωρεεσ",
  "μαια", // el midwife
  "zakat", // Islamic alms
  "leki", // pl medicines
  "lekow", // pl leków
  "hek", // Hanseatische Ersatzkasse; not Theke / Hektar
  "aok", // Allgemeine Ortskrankenkasse; not Laokoon
  "dak", // DAK; also nl "dak" (roof): over-match accepted (Legal: when in doubt, exclude)
  "tk", // Techniker Krankenkasse; "TK Maxx" blanked below. Not Bootkauf
  "bkk", // not a letter sequence inside another word
  "ikk", // not Mikkel
  "dkv", // Deutsche Krankenversicherung; not inside another word
  "sbk", // Siemens-Betriebskrankenkasse; not inside another word
  "techniker", // Techniker Krankenkasse; not Elektrotechniker
  "pkv",
  "gkv",
  "care home",
  "mutuelle", // fr health insurance
  "nfz", // pl public health fund
  "optica", // es/pt óptica (shop); "fibra óptica" blanked below
  "opticas", // es/pt plural (Ópticas Carol)
  "opticos",
  "oticas",
  "optico",
  "otica", // pt-BR ótica
  "ottica", // it
  "ottico",
  "ottiche", // it plural
  "ottici",
  "οπτικα",
  "psy", // fr
  "salute", // it health
  "омс", // ru compulsory health insurance
  "дмс",
  // Legal L-141: short health, party and adult markers.
  // "kist" is the payslip abbreviation of Kirchensteuer. "Kiste" stays eligible.
  "lab",
  "ergo",
  "logo",
  "adult",
  "volt",
  "odp",
  "npd",
  "kist",
];

/**
 * Ordinary words that contain a stem above. They are blanked out before
 * matching, so a real Art. 9 term elsewhere in the same label still matches
 * (e.g. "Hospitality Klinik" stays excluded via "klinik").
 */
const SAFE_CONTAINS: readonly string[] = [
  "hospitality", // not "hospital"
  "schlaege", // Zuschlaege/Vorschlaege/Abschlaege; not da "laege"
  "tiermedizin", // vet; not "medizin"
  "veterinarmedizin",
  "zahnburst", // Zahnbürste; not "zahn"
  "zahnbuerst",
  "zahnpasta",
];

/**
 * Municipal "Gemeinde…" words, blanked out unless a church / religious
 * community prefix precedes them (Kirchgemeindesteuer, Kultusgemeindesteuer
 * keep their match). Bare "Gemeinde" alone is not excluded (municipal fees).
 */
const SAFE_GEMEINDE: readonly string[] = [
  "gemeindesteuer",
  "gemeindewerk",
  "gemeindeabgab",
  "gemeinde abgab",
  "gemeindeverwaltung",
  "gemeindekasse",
];
const SAFE_GEMEINDE_LOOKBEHIND = "(?<!kirch|kirchen|kultus|pfarr)";

/**
 * Word-start ordinary words, blanked out the same way (word-start so
 * "Krankenpflegemittel" keeps its "krankenpfleg" match).
 */
const SAFE_WORD_START: readonly string[] = [
  "schwarzt", // Schwarztee; not "arzt"
  "pflegeprodukt", // cosmetics; not "pflege"
  "pflegemittel",
];

/** Whole-word ordinary phrases, blanked out the same way. */
const SAFE_WHOLE_WORD: readonly string[] = [
  "union investment", // fund company; not "union"
  "credit union",
  "politie", // nl police (not politiek); not "politi"
  "politi", // da police (not politik)
  "politiet",
  "churchill", // not "church"
  "european union", // not "union"
  "europaische union",
  "europaeische union",
  "fibra optica", // fibre internet; not "optica"
  "fibra otica",
  "fibra ottica",
  "temple bar", // not "temple"
  "rehau", // company / town; not "reha"
  "auto pflege",
  "auto-pflege",
  "garten pflege",
  "garten-pflege",
  "tk maxx", // clothing store; not "tk"
  // Personal Care in German: a drugstore, not "pflege" as nursing.
  "drogerie & pflege",
  "drogerie, pflege",
];

const BOUNDARY_BEFORE = "(?<![\\p{L}\\p{N}])";
const BOUNDARY_AFTER = "(?![\\p{L}\\p{N}])";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * "Dr. med." / "Dr.med" / "Dr med". Bare "Dr." stays eligible (Dr. Oetker).
 * Applied to `normalizeArt9Label` (dots and spaces kept).
 */
const DR_MED = new RegExp(
  `${BOUNDARY_BEFORE}dr\\.?\\s*med${BOUNDARY_AFTER}`,
  "u",
);

/** Compiled patterns, applied to `normalizeArt9Label(label)`. */
export const ART9_CUSTOM_LABEL_PATTERNS: readonly RegExp[] = [
  DR_MED,
  ...CONTAINS.map((stem) => new RegExp(escapeRegExp(stem), "u")),
  ...WORD_START.map(
    (stem) => new RegExp(`${BOUNDARY_BEFORE}${escapeRegExp(stem)}`, "u"),
  ),
  ...WHOLE_WORD.map(
    (word) =>
      new RegExp(
        `${BOUNDARY_BEFORE}${escapeRegExp(word)}${BOUNDARY_AFTER}`,
        "u",
      ),
  ),
];

const SAFE_PATTERN = new RegExp(
  [
    ...SAFE_CONTAINS.map(escapeRegExp),
    ...SAFE_GEMEINDE.map(
      (word) => `${SAFE_GEMEINDE_LOOKBEHIND}${escapeRegExp(word)}`,
    ),
    ...SAFE_WORD_START.map((stem) => `${BOUNDARY_BEFORE}${escapeRegExp(stem)}`),
    ...SAFE_WHOLE_WORD.map(
      (word) => `${BOUNDARY_BEFORE}${escapeRegExp(word)}${BOUNDARY_AFTER}`,
    ),
  ].join("|"),
  "gu",
);

/** Blank out known ordinary words that would otherwise over-match. */
function maskSafeArt9Phrases(normalized: string): string {
  return normalized.replace(SAFE_PATTERN, " ");
}

export function isArt9BuiltInCategory(category: string): boolean {
  if (typeof category !== "string") return false;
  const value = category.trim();
  if (!value) return false;
  return ART9_BUILT_IN_CATEGORIES.includes(value);
}

export function matchesArt9CustomLabel(label: string): boolean {
  if (typeof label !== "string") return false;
  const value = maskSafeArt9Phrases(normalizeArt9Label(label));
  if (!value.trim()) return false;
  return ART9_CUSTOM_LABEL_PATTERNS.some((pattern) => pattern.test(value));
}

/** True when the category must never become a fact. */
export function isArt9ExcludedCategory(category: string): boolean {
  return isArt9BuiltInCategory(category) || matchesArt9CustomLabel(category);
}
