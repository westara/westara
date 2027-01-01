/**
 * Claims guard for public copy — feature canon v1.4
 * (docs/marketing/feature-canon.md).
 *
 * - `CANON_BANNED_CLAIM_PATTERNS`: what the canon says we must not say, in
 *   every locale and on every surface (marketing site, Help, product app).
 * - `MARKETING_BANNED_CLAIM_PATTERNS`: canon + stricter marketing-only rules
 *   (no "unlimited" AI, no vendor names, no trial day counts other than the
 *   real 34 days, no "training" talk at all).
 *
 * Legal pages (privacy / imprint / terms) are exempt: they must name
 * processors and regions. Keep this list in sync with Product / Chief of
 * Staff review whenever the canon changes.
 */
import { aiCreditOwnKeyLines } from "./ai-credit-cost-shared";

type ClaimPattern = { id: string; pattern: RegExp };

const UNLIMITED =
  "(?:unbegrenzt\\p{L}*|unlimited|illimit\\p{L}*|ilimitad\\p{L}*|onbeperkt\\p{L}*|nieograniczon\\p{L}*|nielimitowan\\p{L}*|bez limitu|безлимитн\\p{L}*|без ограничений|без лимита|απεριόριστ\\p{L}*|ubegræns\\p{L}*)";
const AI_WORD =
  "(?<![\\p{L}])(?:ai|ki|ia|ии|τν|ai-\\p{L}+|ki-\\p{L}+|credits?|kredit\\p{L}*|crédits?|créditos?|crediti|кредит\\p{L}*|μονάδ\\p{L}*)(?![\\p{L}])";
const GAP = "[\\s\\u00a0]+(?:\\S+[\\s\\u00a0]+){0,2}";
const DAYS =
  "(?:tage|tagen|tägig\\p{L}*|days?|jours?|días|dias|giorni|dagen|dage|dages|dni|дн\\p{L}*|дня|ημέρ\\p{L}*)";

const OR_WORD = "(?:or|oder|ou|o|of|eller|albo|lub|или|ή)";
const AND_WORD = "(?:and|und|et|y|e|en|og|i|oraz|и|και)";
const TODAY_WORD =
  "(?:today|heute|aujourd[’']hui|hoy|oggi|vandaag|i dag|dziś|dzisiaj|hoje|сегодня|σήμερα)";
const EXCHANGE =
  "(?<![\\p{L}\\p{N}])(?:coinbase|kraken|binance|bitpanda|bitstamp|metamask|ledger live|trezor suite)(?![\\p{L}\\p{N}])";
const CONNECT_WORD =
  "(?:connect\\p{L}*|verbind\\p{L}*|anbind\\p{L}*|anschlie\\p{L}*|sync\\p{L}*|integrat\\p{L}*|integrier\\p{L}*|connexion|connect\\p{L}*|conect\\p{L}*|colleg\\p{L}*|kobl\\p{L}*|forbind\\p{L}*|połącz\\p{L}*|ligar|ligaç\\p{L}*|подключ\\p{L}*|σύνδεσ\\p{L}*|συνδέ\\p{L}*)";
const NEVER_WORD =
  "(?:never|nie|niemals|jamais|nunca|mai|nooit|aldrig|nigdy|никогда|ποτέ)";
const LEAVE_WORD =
  "(?:leaves?|leaving|verlässt|verlassen|quitte\\p{L}*|sale\\p{L}*|esce\\p{L}*|verlaat|verlaten|forlader|opuszcza\\p{L}*|sai\\p{L}*|saem|покида\\p{L}*|φεύγ\\p{L}*|βγαίν\\p{L}*)";
const PLACE_WORD =
  "(?:EU|Europ\\p{L}*|Deutschland|Germany|Allemagne|Alemania|Germania|Duitsland|Tyskland|Niemiec|Alemanha|Германи\\p{L}*|Γερμανί\\p{L}*|ЕС|Евросоюз\\p{L}*|ΕΕ|UE)";
const NOT_START = "(?<![\\p{L}\\p{N}])";
const NOT_END = "(?![\\p{L}\\p{N}])";
const NEGATION =
  "(?:not|never|no|nothing|nichts|rien|nada|niente|niets|intet|nic|ничего|τίποτα|nicht|nie|niemals|kein\\p{L}*|ne|pas|jamais|nunca|non|mai|niet|nooit|geen|ikke|aldrig|aldri|nigdy|não|не|никогда|δεν|ποτέ|μη)";
const TRAINING_WORD =
  "(?:training|train(?:ed|s)?|trainier\\p{L}*|entrena\\p{L}*|entraîn\\p{L}*|addestr\\p{L}*|trein\\p{L}*|træn\\p{L}*|trening\\p{L}*|trenowa\\p{L}*|обучени\\p{L}*|обуча\\p{L}*|εκπαίδευ\\p{L}*)";
const SOON_WORD =
  "(?:coming soon|soon|demnächst|bald|bientôt|pronto|presto|binnenkort|snart|wkrótce|em breve|скоро|σύντομα)";
const SOURCE_WORD =
  "(?:from (?:the )?source|aus dem quellcode|depuis les sources|desde el código|dal codice|vanaf de broncode|fra kildekoden|ze źródeł|a partir do código|из исходного кода|από τον πηγαίο)";

const NEVER_LEAVES_RE = new RegExp(
  `${NOT_START}(?:${NEVER_WORD})${NOT_END}`,
  "giu",
);
const LEAVE_RE = new RegExp(LEAVE_WORD, "giu");
const PLACE_RE = new RegExp(`${NOT_START}(?:${PLACE_WORD})${NOT_END}`, "giu");

type NeverLeavesKind = "n" | "l" | "p";

/**
 * Bounded “never”, a “leaves” stem, and a place, within 80 characters of
 * one sentence. Word hits are collected once so a rendered page stays cheap.
 */
function execNeverLeavesEu(text: string): RegExpExecArray | null {
  const hits: { index: number; kind: NeverLeavesKind; length: number }[] = [];
  const collect = (re: RegExp, kind: NeverLeavesKind) => {
    re.lastIndex = 0;
    for (;;) {
      const match = re.exec(text);
      if (!match) break;
      hits.push({ index: match.index, kind, length: match[0].length });
      if (match[0].length === 0) re.lastIndex += 1;
    }
  };
  collect(NEVER_LEAVES_RE, "n");
  collect(LEAVE_RE, "l");
  collect(PLACE_RE, "p");
  if (hits.length < 3) return null;
  hits.sort((a, b) => a.index - b.index);

  const count: Record<NeverLeavesKind, number> = { n: 0, l: 0, p: 0 };
  let left = 0;
  for (let right = 0; right < hits.length; right += 1) {
    const endHit = hits[right];
    if (!endHit) continue;
    count[endHit.kind] += 1;
    while (left < right) {
      const startHit = hits[left];
      if (!startHit) break;
      const tooWide = endHit.index - startHit.index > 80;
      const broken =
        tooWide || hasSentenceBreak(text, startHit.index, endHit.index);
      if (!broken) break;
      count[startHit.kind] -= 1;
      left += 1;
    }
    if (count.n === 0 || count.l === 0 || count.p === 0) continue;
    const startHit = hits[left];
    if (!startHit) return null;
    let end = startHit.index + startHit.length;
    for (let k = left; k <= right; k += 1) {
      const hit = hits[k];
      if (hit) end = Math.max(end, hit.index + hit.length);
    }
    const matched = text.slice(startHit.index, end);
    return Object.assign([matched], {
      index: startHit.index,
      input: text,
    }) as RegExpExecArray;
  }
  return null;
}

function hasSentenceBreak(text: string, from: number, to: number): boolean {
  for (let i = from; i < to; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 46 || code === 59) return true;
  }
  return false;
}

function neverLeavesEuPattern(): RegExp {
  const pattern = new RegExp(`${NOT_START}(?:${NEVER_WORD})${NOT_END}`, "iu");
  pattern.exec = (text: string) => execNeverLeavesEu(String(text));
  return pattern;
}

/** Canon v1.4 “do not say” list — all locales, all public surfaces. */
export const CANON_BANNED_CLAIM_PATTERNS: ReadonlyArray<ClaimPattern> = [
  {
    // Canon: never “never leaves the EU / Germany” (AI requests go to xAI, US).
    id: "never-leaves-eu",
    pattern: neverLeavesEuPattern(),
  },
  {
    id: "stays-in-eu",
    // “Your accounts stay in the EU” is the same promise in other words.
    pattern:
      /(?<![\p{L}])(?:stays?|remain\p{L}*|bleib\p{L}*|rest\p{L}*|permanec\p{L}*|rimang\p{L}*|blijf\p{L}*|blijven|forbliver|bliver|pozostaj\p{L}*|ficam|fica|остаются|остаётся|παραμέν\p{L}*)[\s\u00a0]+(?:\p{L}+[\s\u00a0]+){0,2}(?:EU|ЕС|ΕΕ|UE)(?![\p{L}\p{N}])/iu,
  },
  {
    id: "zero-knowledge",
    pattern:
      /zero[\s\u00a0-]?knowledge|zero[\s\u00a0-]?access|null[\s\u00a0-]?wissen|zéro[\s\u00a0-]connaissance|conocimiento[\s\u00a0]cero|conoscenza[\s\u00a0]zero|nul[\s\u00a0-]kennis|nul[\s\u00a0-]viden|zerowej[\s\u00a0]wiedzy|wiedzy[\s\u00a0]zerowej|conhecimento[\s\u00a0]zero|нулев\p{L}*[\s\u00a0]+(?:разглашени|знани)|μηδενικής[\s\u00a0]γνώσης/iu,
  },
  {
    // Canon: do not say staff cannot read cloud books; self-host DB line only
    // once a ready-to-run Docker image ships.
    id: "staff-no-access",
    pattern:
      /staff[\s\u00a0]+(?:cannot|can[’']t|can not|never|do(?:es)? not)[\s\u00a0]+(?:see|read|access|view)|(?<![\p{L}])(?:mitarbeiter(?:innen)?|personal|team)[\s\u00a0]+(?:sieht|sehen|liest|lesen)[\s\u00a0][^.]{0,40}?nicht|(?<![\p{L}])(?:mitarbeiter(?:innen)?|personal|team)[\s\u00a0]+(?:kann|können)[\s\u00a0][^.]{0,40}?nicht[\s\u00a0]+(?:sehen|lesen|einsehen|zugreifen)|personnel ne (?:voit|peut (?:pas )?(?:voir|lire))|personal no (?:ve|puede ver|puede leer|tiene acceso)|personale non (?:vede|può (?:vedere|leggere))|personeel (?:ziet|kan)[^.]{0,30}niet (?:zien|lezen|inzien)|personeel ziet[^.]{0,30}niet|personalet (?:ser|kan se|kan læse) ikke|personalet ikke (?:ser|kan se)|personel nie (?:widzi|może (?:zobaczyć|czytać)|ma dostępu)|equipa não (?:vê|pode ver|pode ler)|сотрудники не (?:видят|могут (?:видеть|читать|прочитать))|προσωπικό δεν (?:βλέπει|μπορεί να (?:δει|διαβάσει))/iu,
  },
  {
    id: "box-database",
    pattern:
      /box[\s\u00a0-]database|box-datenbank|boks-databasen|boksens database|base de (?:la|données de la) (?:caja|boîte)|base de datos de la caja|database del box|bazy skrzynki|bazę skrzynki|base da caixa|базу коробки|базы коробки|βάση (?:δεδομένων )?του κουτιού/iu,
  },
  {
    id: "non-access-promise",
    pattern:
      /non[\s\u00a0-]access promise|nicht-zugriffs-versprechen|zugriffsverzicht|promesse de non-accès|promesa de no acceso|promessa di non accesso|niet-toegangsbelofte|løfte om ikke-adgang|obietnic\p{L}* braku dostępu|promessa de não acesso|обещани\p{L}* отсутствия доступа|υπόσχεση μη πρόσβασης/iu,
  },
  {
    id: "not-used-for-training",
    pattern: new RegExp(
      `${NOT_START}${NEGATION}${NOT_END}[^.;\\n]{0,40}?${NOT_START}${TRAINING_WORD}|${NOT_START}${TRAINING_WORD}[^.;\\n]{0,20}?${NOT_START}${NEGATION}${NOT_END}`,
      "iu",
    ),
  },
  {
    // Legal 1 Oct: unchecked AI claims — replaced by Legal's AI data line.
    id: "kept-as-profile",
    pattern:
      /(?:(?:kept|stored|saved|held) as a profile|als profil (?:gespeichert|gehalten|behalten)|nicht als profil|(?:gardé|conservé)\p{L}* comme profil|conservation en profil|como perfil|come profilo|als profiel|jako profil|som (?:en )?profil|ως προφίλ|как профиль|профиль не сохраня\p{L}*)(?!\p{L})/iu,
  },
  {
    id: "minimal-slice",
    pattern:
      /minimal(?:e|en|er)? (?:slice|ausschnitt)|extrait minimal|recorte mínimo|(?:estratto|stralcio) minimo|minimaal stukje?|minimaln\p{L}* wycin\p{L}*|minimalt udsnit|ελάχιστο απόσπασμα|минимальн\p{L}* (?:срез|фрагмент)/iu,
  },
  {
    id: "never-dump-financial-life",
    pattern:
      /whole financial life|full financial picture|dump of (?:your )?(?:whole |entire )?(?:financial life|everything)|ganz\p{L}* finanzleben|gesamtes finanzbild|tout\p{L}* (?:votre |la )?vie financière|tod[ao] (?:su |la |a )?(?:sua )?vida financ(?:ier|eir)a|tutta (?:la )?(?:sua )?vita finanziaria|hele financiële leven|cał\p{L}* życi\p{L}* finansow\p{L}*|hele (?:dit )?økonomiske liv|(?:όλη|ολόκληρ\p{L}*) (?:την |της )?οικονομικ\p{L}* (?:σας )?ζω\p{L}*|вс[яюей]\p{L}* финансов\p{L}* жизн\p{L}*/iu,
  },
  {
    // store:false is not zero data retention — never promise "not stored" for AI.
    id: "ai-not-stored",
    pattern:
      /(?<!\p{L})(?:ai|ki|provider|anbieter|ask westara|westara fragen)(?!\p{L})[^.;\n]{0,60}?(?:not stored|never stored|nicht gespeichert|nie gespeichert|zero (?:data )?retention)|(?:not stored|never stored|nicht gespeichert|nie gespeichert)[^.;\n]{0,40}?(?:by (?:the|our) ai|beim ki|vom ki|ai provider|ki-anbieter)/iu,
  },
  {
    id: "ibkr-coming-soon",
    pattern: new RegExp(
      `(?:ibkr|interactive[\\s\\u00a0-]brokers)[^.;]{0,40}?${SOON_WORD}|${SOON_WORD}[^.;]{0,40}?(?:ibkr|interactive[\\s\\u00a0-]brokers)`,
      "iu",
    ),
  },
  {
    id: "docker-today",
    // "Docker today", "Docker from source today", "Docker aus dem Quellcode heute" …
    pattern: new RegExp(`docker[^.;()]{0,40}?${TODAY_WORD}`, "iu"),
  },
  {
    id: "today-docker",
    // "today with Docker", "heute per Docker" — but not
    // "technical setup today. A ready-to-run Docker image …".
    pattern: new RegExp(`${TODAY_WORD}[^.;()]{0,30}?docker`, "iu"),
  },
  {
    id: "docker-available-now",
    pattern:
      /docker[^.;]{0,30}?(?:jetzt verfügbar|ab sofort|available now|now available|disponible (?:dès )?maintenant|disponible ya|disponibile ora|nu beschikbaar|tilgængelig nu|dostępn\p{L}* teraz|disponível agora|уже доступ\p{L}*|διαθέσιμ\p{L}* τώρα)/iu,
  },
  {
    id: "docker-from-source",
    pattern: new RegExp(`docker[\\s\\u00a0]+${SOURCE_WORD}`, "iu"),
  },
  {
    id: "or-docker",
    pattern: new RegExp(
      `(?:^|[\\s(])${OR_WORD}[\\s\\u00a0]+docker(?![\\p{L}-])|docker[\\s\\u00a0]+${OR_WORD}[\\s\\u00a0]+start9`,
      "iu",
    ),
  },
  {
    // "Start9, Docker", "Start9 / Docker", "Start9 und Docker" sell both as
    // ready today. "Docker image and Start9 package in progress" is fine.
    id: "start9-docker-pair",
    pattern: new RegExp(
      `start9(?:[\\s\\u00a0]+os)?[\\s\\u00a0]*(?:,|\\/|[\\s\\u00a0]${AND_WORD}[\\s\\u00a0])[\\s\\u00a0]*docker|docker[\\s\\u00a0]*(?:,|\\/)[\\s\\u00a0]*start9`,
      "iu",
    ),
  },
  {
    id: "install-today",
    pattern: new RegExp(
      `(?:install|installier|instal|installe|instala|installa|installeer|installér|установ|εγκατάστ)\\p{L}*[^.;:]{0,15}?${TODAY_WORD}`,
      "iu",
    ),
  },
  {
    // Canon v1.4.1: do not say "everything converts" or that past figures
    // re-convert into the home currency.
    id: "everything-converts",
    pattern:
      /everything (?:converts|is converted|gets converted)|converts everything|alles wird (?:in [^.]{0,30})?umgerechnet|(?:past|historical|older) (?:figures|values|numbers)[^.]{0,30}re-?convert|rückwirkend umgerechnet/iu,
  },
  {
    // Canon v1.4: crypto beyond Bitcoin arrives via eToro and file import; do
    // not claim direct exchange or wallet connections other than Bitcoin zpub.
    // Naming an exchange as a manual-account example is fine.
    id: "direct-exchange-connection",
    pattern: new RegExp(
      `${CONNECT_WORD}[^.;\\n]{0,40}?${EXCHANGE}|${EXCHANGE}[^.;\\n]{0,40}?${CONNECT_WORD}`,
      "iu",
    ),
  },
  {
    // Canon v1.4 roadmap — never a feature claim until live.
    id: "roadmap-claim",
    pattern:
      /emergency[\s\u00a0-]access|heir[\s\u00a0-]access|notfallzugang|notfall-zugang|erbenzugang|accès d[’']urgence|acceso de emergencia|accesso di emergenza|noodtoegang|nødadgang|dostęp awaryjny|acesso de emergência|экстренн\p{L}* доступ|πρόσβαση έκτακτης ανάγκης|document[\s\u00a0-]vault|dokumenten-?(?:tresor|safe)|coffre-fort (?:de|à) documents|(?<![\p{L}\p{N}])IRR(?![\p{L}\p{N}])|interne[rn]? zinsfu(?:ß|ss)|share[\s\u00a0-]links?(?![\p{L}])/iu,
  },
];

/** Marketing site (landing, plans, intent pages, auth shells): canon + stricter rules. */
export const MARKETING_BANNED_CLAIM_PATTERNS: ReadonlyArray<ClaimPattern> = [
  // Any "<n> Tage / days" count other than the real 34-day trial
  // (e.g. "14-day trial", "30 Tage testen").
  {
    id: "day-count",
    pattern: new RegExp(
      `(?<![\\d.,])(?!34(?![\\d.,]))\\d+[\\s\\u00a0-]*${DAYS}(?!\\p{L})`,
      "iu",
    ),
  },
  {
    // Canon v1.4.1: Family AI is 300 credits per household per month, never
    // "unlimited". (Investment caps 25 / 150 / unlimited are canon and shown.)
    id: "unlimited-ai",
    pattern: new RegExp(
      `${UNLIMITED}${GAP}${AI_WORD}|${AI_WORD}${GAP}${UNLIMITED}`,
      "iu",
    ),
  },
  { id: "neon", pattern: /\bneon\b/iu },
  // Grok may be named on marketing pages. xAI stays out,
  // and Help keeps its own rule below.
  { id: "xai", pattern: /\bxai\b/iu },
  {
    id: "training",
    pattern:
      /training|trainiert|entrenamiento|entrenar|entraînement|addestramento|treino|trening|обучени|εκπαίδευση|træning/iu,
  },
  ...CANON_BANNED_CLAIM_PATTERNS,
];

/** Help library (all 11 locales): canon + no database vendor names. */
export const HELP_BANNED_CLAIM_PATTERNS: ReadonlyArray<ClaimPattern> = [
  { id: "neon", pattern: /\bneon\b/iu },
  // Canon v1.4.1: external copy never names the AI vendor.
  { id: "ai-vendor", pattern: /\bgrok\b|\bxai\b|x\.ai\b/iu },
  ...CANON_BANNED_CLAIM_PATTERNS,
];

/**
 * Extra claims banned on the public /plans page (cards, comparison, sovereign
 * block, FAQ data) in every locale. Since canon v1.4 this is the full canon
 * list (Docker-today, "(or Docker)", staff / box-database, EU, training …).
 */
export const MARKETING_PLANS_BANNED_CLAIM_PATTERNS: ReadonlyArray<ClaimPattern> =
  CANON_BANNED_CLAIM_PATTERNS;

/** "in the EU", "in Frankfurt", "in Germany" in all 11 locales, never "outside the EU". */
const IN_EU_PLACE = `${NOT_START}(?:in (?:the |der |de )?(?:EU|Frankfurt|Germany|Deutschland|Duitsland|Germania)|i (?:EU|Frankfurt|Tyskland)|en (?:la UE|Alemania|Fr[aá]n[ck]fort|Allemagne)|dans l[’']UE|à Francfort|nell[’']UE|a Francoforte|na (?:UE|Alemanha)|em Frankfurt|w (?:UE|Niemczech)|we Frankfurcie|στην ΕΕ|στη (?:Γερμανία|Φρανκφούρτη)|в (?:ЕС|Германии)|во Франкфурте)${NOT_END}`;
const STORE_WORD = `${NOT_START}(?:stor(?:e|es|ed|age)|host(?:ed|ing|et|es)?|books|bücher|gehostet|gespeichert|speicher\\p{L}*|liegen|lagr\\p{L}*|lagring|gem(?:t|mes|mer)|opbevar\\p{L}*|regnskaber|opslag|opgeslagen|slaan|bewa(?:ar|ard|ren)|αποθ[ηή]κ\\p{L}*|φιλοξεν\\p{L}*|almacen\\p{L}*|aloja\\p{L}*|guarda\\p{L}*|stock(?:é|ée|és|ées|age)|héberg\\p{L}*|enregistr\\p{L}*|conserva\\p{L}*|archivia\\p{L}*|registriamo|armazen\\p{L}*|przechow\\p{L}*|zapisuj\\p{L}*|хран\\p{L}*|размещ\\p{L}*)${NOT_END}`;
const SECURED_WORD =
  "(?:encrypted|protected|verschlüsselt|geschützt|krypteret|beskyttet|versleuteld|beschermd|chiffré|protégé|cifrado|protegido|crittografato|protetto|encriptado|zaszyfrowane|chronione|κρυπτογραφημένα|προστατευμένα|зашифровано|защищено|защита)";

/**
 * EU hosting is on hold (C-02): no user-facing copy may say where the books
 * are stored, in any locale. Legal pages are exempt. Kept apart from the
 * canon list because that list also filters AI answers at runtime.
 */
export const EU_STORAGE_CLAIM_PATTERNS: ReadonlyArray<ClaimPattern> = [
  {
    id: "eu-storage",
    pattern: new RegExp(
      `${STORE_WORD}[^.;:!?\\n]{0,40}?${IN_EU_PLACE}|${IN_EU_PLACE}[^.;:!?\\n]{0,20}?${STORE_WORD}`,
      "iu",
    ),
  },
  {
    id: "eu-hosting-label",
    pattern:
      /(?<![\p{L}])(?:EU|UE|ΕΕ|ЕС)[\s\u00a0-]+(?:storage|hosting|hosted|speicherung|lagring|opslag|vault)(?!\p{L})/iu,
  },
  {
    // "Encrypted. In Frankfurt.", "Encrypted · EU", "Protected in Germany".
    id: "secured-in-eu",
    pattern: new RegExp(
      `${NOT_START}${SECURED_WORD}[^\\p{L}]{1,8}(?:em>)?(?:${IN_EU_PLACE}|(?:EU|UE|ΕΕ|ЕС)${NOT_END})`,
      "iu",
    ),
  },
];

function findClaims(
  strings: readonly string[],
  patterns: ReadonlyArray<ClaimPattern>,
): string[] {
  const hits: string[] = [];
  for (const text of strings) {
    for (const { id, pattern } of patterns) {
      const m = pattern.exec(text);
      if (m) {
        const start = Math.max(0, m.index - 40);
        hits.push(`${id}: …${text.slice(start, m.index + m[0].length + 40)}…`);
      }
    }
  }
  return hits;
}

/** Returns `id: text` for each canon claim hit (empty when clean). */
export function findCanonBannedClaims(strings: readonly string[]): string[] {
  return findClaims(strings, CANON_BANNED_CLAIM_PATTERNS);
}

/** Returns `id: text` for each EU storage or hosting claim (empty when clean). */
export function findEuStorageClaims(strings: readonly string[]): string[] {
  return findClaims(strings, EU_STORAGE_CLAIM_PATTERNS);
}

/** Returns `id: text` for each /plans-only banned claim hit (empty when clean). */
export function findMarketingPlansBannedClaims(
  strings: readonly string[],
): string[] {
  return findClaims(strings, MARKETING_PLANS_BANNED_CLAIM_PATTERNS);
}

/**
 * Help may name xAI only in Legal's own-key sentence.
 * Every other vendor mention still fails.
 */
function withoutOwnKeyDisclosure(text: string): string {
  let next = text;
  for (const line of aiCreditOwnKeyLines()) {
    next = next.replaceAll(line, "");
  }
  return next;
}

/**
 * L-160 names the pre-registered MCP client "Grok Bot".
 * "Grok" and "xAI" on their own still fail.
 */
function withoutHelpAllowlist(text: string): string {
  return withoutOwnKeyDisclosure(text).replaceAll("Grok Bot", "");
}

/** Returns `id: text` for each Help banned claim hit (empty when clean). */
export function findHelpBannedClaims(strings: readonly string[]): string[] {
  return findClaims(
    strings.map(withoutHelpAllowlist),
    HELP_BANNED_CLAIM_PATTERNS,
  );
}

/** Collect every string leaf (values only, not keys) from a copy bundle. */
export function collectMarketingCopyStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return [];
  if (Array.isArray(value)) return value.flatMap(collectMarketingCopyStrings);
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(collectMarketingCopyStrings);
  }
  return [];
}

/** Non-copy keys in Help content (search keywords, ids, links). */
const HELP_NON_COPY_KEYS = new Set(["keywords", "id", "href", "slug", "icon"]);

/** Collect reader-visible strings from a Help content bundle (skips keywords / ids). */
export function collectHelpCopyStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectHelpCopyStrings);
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, v]) =>
      HELP_NON_COPY_KEYS.has(key) ? [] : collectHelpCopyStrings(v),
    );
  }
  return [];
}

/**
 * Canon v1.4 bans "IRR" as a roadmap claim: portfolio IRR tracking is not
 * live. The investment calculator works out an IRR from numbers the captain
 * types, so its own copy may name it: the `calculators` message namespace
 * and the `calculators` Help section. Only the IRR token is exempt there.
 * Every other canon rule still applies to that copy.
 */
export const CALCULATOR_IRR_SCOPE = "calculators";

/** Same token as the roadmap rule's IRR branch. */
const IRR_TOKEN = /(?<![\p{L}\p{N}])IRR(?![\p{L}\p{N}])/giu;

/** Removes the IRR token so the roadmap rule skips it (calculator copy only). */
export function withoutCalculatorIrr(text: string): string {
  return text.replace(IRR_TOKEN, "");
}

/**
 * Strings of a message bundle or namespace snippet for the canon scan.
 * IRR is allowed under the top-level `calculators` key only.
 */
export function collectCanonMessageStrings(
  messages: Record<string, unknown>,
  collect: (value: unknown) => string[] = collectMarketingCopyStrings,
): string[] {
  const { [CALCULATOR_IRR_SCOPE]: calculators, ...rest } = messages;
  return [...collect(rest), ...collect(calculators).map(withoutCalculatorIrr)];
}

/**
 * Strings of a Help payload for the canon scan.
 * IRR is allowed in the `calculators` section only.
 */
export function collectCanonHelpStrings<
  T extends { sections: readonly { id: string }[] },
>(
  payload: T,
  collect: (value: unknown) => string[] = collectHelpCopyStrings,
): string[] {
  const inScope = (section: { id: string }) =>
    section.id === CALCULATOR_IRR_SCOPE;
  const rest = {
    ...payload,
    sections: payload.sections.filter((section) => !inScope(section)),
  };
  const calculators = payload.sections.filter(inScope);
  return [...collect(rest), ...collect(calculators).map(withoutCalculatorIrr)];
}

/** Returns `id: text` for each banned claim hit (empty when clean). */
export function findMarketingBannedClaims(
  strings: readonly string[],
): string[] {
  return findClaims(strings, MARKETING_BANNED_CLAIM_PATTERNS);
}
