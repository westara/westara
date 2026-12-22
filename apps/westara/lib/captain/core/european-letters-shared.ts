/**
 * Display and match helpers for European letters (Latin, Greek, Cyrillic).
 * Decode of CAMT/CSV bytes lives in import-text-encoding-shared.
 */

const REPLACEMENT = "\uFFFD";

/**
 * Letters that do not NFKD-decompose to ASCII (stroke, slashed O, …).
 * Applied after German ae/oe/ue and combining-mark strip.
 */
const STROKE_FOLD: ReadonlyArray<readonly [RegExp, string]> = [
  [/ł/g, "l"],
  [/ø/g, "o"],
  [/đ/g, "d"],
  [/ħ/g, "h"],
  [/ŧ/g, "t"],
  [/ð/g, "d"],
  [/þ/g, "th"],
  [/ı/g, "i"],
  [/ŋ/g, "n"],
  [/ĸ/g, "k"],
];

/** Fold for search / rule needles — keeps typing ü as ue, é as e, ł as l. */
export function foldEuropeanLetters(value: string | null | undefined): string {
  if (!value) return "";
  let s = value.normalize("NFC").toLowerCase();
  s = s.replaceAll("ß", "ss").replaceAll("æ", "ae").replaceAll("œ", "oe");
  s = s.replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue");
  s = s.normalize("NFD").replace(/\p{M}/gu, "");
  for (const [pattern, replacement] of STROKE_FOLD) {
    s = s.replace(pattern, replacement);
  }
  return s;
}

export function nfcDisplayText(value: string | null | undefined): string {
  if (!value) return "";
  return value.normalize("NFC");
}

/** HTML 4 Latin-1 letter entities + a few extras CAMT files still emit. */
const XML_NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  Agrave: "À",
  Aacute: "Á",
  Acirc: "Â",
  Atilde: "Ã",
  Auml: "Ä",
  Aring: "Å",
  AElig: "Æ",
  Ccedil: "Ç",
  Egrave: "È",
  Eacute: "É",
  Ecirc: "Ê",
  Euml: "Ë",
  Igrave: "Ì",
  Iacute: "Í",
  Icirc: "Î",
  Iuml: "Ï",
  ETH: "Ð",
  Ntilde: "Ñ",
  Ograve: "Ò",
  Oacute: "Ó",
  Ocirc: "Ô",
  Otilde: "Õ",
  Ouml: "Ö",
  Oslash: "Ø",
  Ugrave: "Ù",
  Uacute: "Ú",
  Ucirc: "Û",
  Uuml: "Ü",
  Yacute: "Ý",
  THORN: "Þ",
  szlig: "ß",
  agrave: "à",
  aacute: "á",
  acirc: "â",
  atilde: "ã",
  auml: "ä",
  aring: "å",
  aelig: "æ",
  ccedil: "ç",
  egrave: "è",
  eacute: "é",
  ecirc: "ê",
  euml: "ë",
  igrave: "ì",
  iacute: "í",
  icirc: "î",
  iuml: "ï",
  eth: "ð",
  ntilde: "ñ",
  ograve: "ò",
  oacute: "ó",
  ocirc: "ô",
  otilde: "õ",
  ouml: "ö",
  oslash: "ø",
  ugrave: "ù",
  uacute: "ú",
  ucirc: "û",
  uuml: "ü",
  yacute: "ý",
  thorn: "þ",
  yuml: "ÿ",
  OElig: "Œ",
  oelig: "œ",
  Scaron: "Š",
  scaron: "š",
  Yuml: "Ÿ",
};

/** Unescape XML/HTML letter entities after byte decode. */
export function decodeXmlEntities(raw: string): string {
  return nfcDisplayText(
    raw
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : _;
      })
      .replace(/&#(\d+);/g, (_, dec: string) => {
        const code = Number(dec);
        return Number.isFinite(code) ? String.fromCodePoint(code) : _;
      })
      .replace(/&([a-zA-Z][a-zA-Z0-9]+);/g, (match, name: string) => {
        return XML_NAMED_ENTITIES[name] ?? match;
      }),
  );
}

/**
 * Last-chance heal when a latin-1 byte was stored as U+FFFD.
 * Intact household siblings win; a short Western-European fragment list is
 * fallback for rows already in the DB.
 */
const LATIN1_REPLACEMENT_FRAGMENTS: ReadonlyArray<readonly [string, string]> = [
  [`B${REPLACEMENT}dingen`, "Büdingen"],
  [`M${REPLACEMENT}nchen`, "München"],
  [`K${REPLACEMENT}ln`, "Köln"],
  [`D${REPLACEMENT}sseldorf`, "Düsseldorf"],
  [`N${REPLACEMENT}rnberg`, "Nürnberg"],
  [`W${REPLACEMENT}rzburg`, "Würzburg"],
  [`G${REPLACEMENT}ttingen`, "Göttingen"],
  [`L${REPLACEMENT}beck`, "Lübeck"],
  [`M${REPLACEMENT}nster`, "Münster"],
  [`Osnabr${REPLACEMENT}ck`, "Osnabrück"],
  [`Saarbr${REPLACEMENT}cken`, "Saarbrücken"],
  [`L${REPLACEMENT}neburg`, "Lüneburg"],
  [`T${REPLACEMENT}bingen`, "Tübingen"],
  [`Gie${REPLACEMENT}en`, "Gießen"],
  [`F${REPLACEMENT}rth`, "Fürth"],
  [`Th${REPLACEMENT}ringen`, "Thüringen"],
  [`Z${REPLACEMENT}rich`, "Zürich"],
  [`Li${REPLACEMENT}ge`, "Liège"],
  [`Orl${REPLACEMENT}ans`, "Orléans"],
  [`Malm${REPLACEMENT}`, "Malmö"],
  [`G${REPLACEMENT}teborg`, "Göteborg"],
  [`K${REPLACEMENT}benhavn`, "København"],
  [`Krak${REPLACEMENT}w`, "Kraków"],
  [`Wroc${REPLACEMENT}aw`, "Wrocław"],
  [`Pozna${REPLACEMENT}`, "Poznań"],
  [`Gda${REPLACEMENT}sk`, "Gdańsk"],
  [`f${REPLACEMENT}r `, "für "],
  [`F${REPLACEMENT}r `, "Für "],
  [`${REPLACEMENT}ber`, "über"],
  [`${REPLACEMENT}ffent`, "öffent"],
];

export function repairReplacementChars(
  raw: string | null | undefined,
  knownIntact?: readonly string[] | null,
): string | null {
  const text = raw ?? "";
  if (!text) return raw == null ? null : "";
  if (!text.includes(REPLACEMENT)) return nfcDisplayText(text);

  if (knownIntact && knownIntact.length > 0) {
    const pattern = text
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replaceAll(REPLACEMENT, ".");
    const re = new RegExp(`^${pattern}$`);
    for (const candidate of knownIntact) {
      if (candidate && !candidate.includes(REPLACEMENT) && re.test(candidate)) {
        return nfcDisplayText(candidate);
      }
    }
  }

  let out = text;
  for (const [from, to] of LATIN1_REPLACEMENT_FRAGMENTS) {
    if (out.includes(from)) out = out.replaceAll(from, to);
  }
  return nfcDisplayText(out);
}
