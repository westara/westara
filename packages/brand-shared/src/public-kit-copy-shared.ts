/**
 * Public press kit page copy for marketing locales.
 * Quiet marketing secondary surface — logos, colors, naming for media/partners.
 * Pattern: Linear/SaaS press pages (one lede, short sections, downloadable assets).
 */

import {
  WESTARA_BRAND,
  WESTARA_BRAND_ASSETS,
  westaraPwaIconSrc,
} from "./assets-shared";
import {
  WESTARA_BRAND_EXTERNAL_DO,
  WESTARA_BRAND_EXTERNAL_DONT,
  WESTARA_BRAND_WORDMARK,
} from "./lockup-shared";

export type WestaraPublicKitLocale =
  | "en"
  | "de"
  | "es"
  | "fr"
  | "it"
  | "pt"
  | "nl"
  | "da"
  | "pl"
  | "el"
  | "ru";

export type WestaraPublicKitDownload = {
  id: string;
  label: string;
  href: string;
  meta: string;
  /** Show mark preview plate (vs social image full-bleed). */
  preview: "mark" | "icon" | "og";
};

export type WestaraPublicKitCopy = {
  title: string;
  description: string;
  lead: string;
  nameTitle: string;
  nameBody: string;
  logosTitle: string;
  downloadLabel: string;
  colorsTitle: string;
  usageTitle: string;
  usageLead: string;
  doTitle: string;
  dontTitle: string;
  contactLead: string;
  backHome: string;
  downloads: readonly WestaraPublicKitDownload[];
  colors: readonly { name: string; hex: string; role: string }[];
  doItems: readonly string[];
  dontItems: readonly string[];
};

const DOWNLOADS_EN: readonly WestaraPublicKitDownload[] = [
  {
    id: "mark-full",
    label: "Logo",
    href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
    meta: "Transparent · 800px",
    preview: "mark",
  },
  {
    id: "mark-128",
    label: "Logo · small",
    href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
    meta: "Transparent · 128px",
    preview: "mark",
  },
  {
    id: "icon-dark",
    label: "App icon",
    href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
    meta: "Dark plate",
    preview: "icon",
  },
  {
    id: "og",
    label: "Social image",
    href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
    meta: "1200 × 630",
    preview: "og",
  },
] as const;

const COLORS_EN = [
  {
    name: "Deep Navy",
    hex: WESTARA_BRAND.navy,
    role: "Primary · wordmark · body on light",
  },
  {
    name: "Warm Gold",
    hex: WESTARA_BRAND.gold,
    role: "Accent · mark · not body text",
  },
  {
    name: "Champagne gold",
    hex: WESTARA_BRAND.goldCta,
    role: "Solid CTA fill",
  },
] as const;

const EN: WestaraPublicKitCopy = {
  title: "Press kit",
  description:
    "Official logos, colors, and naming for Westara Software — for press and partners.",
  lead: "Assets and short guidelines for representing Westara Software accurately.",
  nameTitle: "Naming",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} is one word, capital W — the product name. Use ${WESTARA_BRAND_WORDMARK.softwareEntity} in press or SEO when the category must be clear. German cloud SaaS for family wealth — not fashion or jewelry.`,
  logosTitle: "Logos",
  downloadLabel: "Download",
  colorsTitle: "Colors",
  usageTitle: "Usage",
  usageLead:
    "Give the mark room to breathe. These graphics are proprietary — do not alter files, imply endorsement, or use them as part of another product or company name.",
  doTitle: "Do",
  dontTitle: "Don’t",
  contactLead: "Questions about brand use",
  backHome: "← Home",
  downloads: DOWNLOADS_EN,
  colors: COLORS_EN,
  doItems: [...WESTARA_BRAND_EXTERNAL_DO],
  dontItems: [...WESTARA_BRAND_EXTERNAL_DONT],
};

const DE: WestaraPublicKitCopy = {
  title: "Presse-Kit",
  description:
    "Offizielle Logos, Farben und Schreibweise für Westara Software — für Presse und Partner.",
  lead: "Dateien und kurze Regeln, um Westara Software korrekt darzustellen.",
  nameTitle: "Schreibweise",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} ist ein Wort mit großem W — der Produktname. Nutzen Sie ${WESTARA_BRAND_WORDMARK.softwareEntity} in Presse oder SEO, wenn die Kategorie klar sein muss. Deutsche Cloud-SaaS für Familienvermögen — keine Mode oder Schmuck.`,
  logosTitle: "Logos",
  downloadLabel: "Herunterladen",
  colorsTitle: "Farben",
  usageTitle: "Nutzung",
  usageLead:
    "Geben Sie dem Zeichen genug Freiraum. Die Grafiken sind geschützt — Dateien nicht verändern, keine Empfehlung andeuten und sie nicht als Teil eines anderen Produkt- oder Firmennamens verwenden.",
  doTitle: "Ja",
  dontTitle: "Nein",
  contactLead: "Fragen zur Markennutzung",
  backHome: "← Start",
  downloads: [
    {
      id: "mark-full",
      label: "Logo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Transparent · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Logo · klein",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Transparent · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "App-Icon",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Dunkle Platte",
      preview: "icon",
    },
    {
      id: "og",
      label: "Bild für soziale Netze",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Tiefes Navy",
      hex: WESTARA_BRAND.navy,
      role: "Primär · Wordmark · Fließtext hell",
    },
    {
      name: "Warmes Gold",
      hex: WESTARA_BRAND.gold,
      role: "Akzent · Mark · nicht Fließtext",
    },
    {
      name: "Champagner-Gold",
      hex: WESTARA_BRAND.goldCta,
      role: "Feste CTA-Fläche",
    },
  ],
  // Keep length parity with WESTARA_BRAND_EXTERNAL_* (EN arrays).
  doItems: [
    "Transparentes Metall-Kranich-Logo auf hellen und dunklen Flächen",
    "Freiraum ≥ ¼ der Mark-Höhe auf allen Seiten",
    "Wordmark „Westara“ in Inter / System-Sans wenn Platz",
    "In Presse/SEO „Westara Software“ zur Abgrenzung nutzen",
  ],
  dontItems: [
    "Mark umfärben (kein Pink, keine flache Einfarb-Ummarkierung)",
    "Schatten, Fasen oder Outline auf die Glyphe legen",
    "Helle Cream-PWA-Kacheln als öffentliches Logo",
    "Mark strecken oder drehen",
    "Gold (#D4AF37) als Fließtext auf Cream",
  ],
};

const ES: WestaraPublicKitCopy = {
  title: "Kit de prensa",
  description:
    "Logos, colores y nombre oficiales de Westara Software — para prensa y socios.",
  lead: "Recursos y normas breves para representar Westara Software con precisión.",
  nameTitle: "Nombre",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} es una sola palabra, con W mayúscula — el nombre del producto. Use ${WESTARA_BRAND_WORDMARK.softwareEntity} en prensa o SEO cuando deba quedar clara la categoría. SaaS alemán en la nube para el patrimonio familiar — no es moda ni joyería.`,
  logosTitle: "Logos",
  downloadLabel: "Descargar",
  colorsTitle: "Colores",
  usageTitle: "Uso",
  usageLead:
    "Deje espacio alrededor de la marca. Estos gráficos son propios: no altere los archivos, no sugiera un respaldo y no los use como parte de otro producto o razón social.",
  doTitle: "Sí",
  dontTitle: "No",
  contactLead: "Preguntas sobre el uso de la marca",
  backHome: "← Inicio",
  downloads: [
    {
      id: "mark-full",
      label: "Logo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Transparente · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Logo · pequeño",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Transparente · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "Icono de la app",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Fondo oscuro",
      preview: "icon",
    },
    {
      id: "og",
      label: "Imagen para redes",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Azul marino profundo",
      hex: WESTARA_BRAND.navy,
      role: "Principal · nombre · texto sobre claro",
    },
    {
      name: "Oro cálido",
      hex: WESTARA_BRAND.gold,
      role: "Acento · marca · no como texto largo",
    },
    {
      name: "Oro champán",
      hex: WESTARA_BRAND.goldCta,
      role: "Relleno sólido del botón",
    },
  ],
  doItems: [
    "Logo de grulla metálica transparente sobre fondos claros y oscuros",
    "Espacio libre ≥ ¼ de la altura de la marca en todos los lados",
    "Wordmark «Westara» en Inter / sans del sistema si hay espacio",
    "En prensa y SEO, «Westara Software» para distinguir la categoría",
  ],
  dontItems: [
    "Recolorear la marca (ni rosa ni un solo tono plano)",
    "Añadir sombras, biseles o contornos al glifo",
    "Usar las teselas PWA crema de prueba como logo público",
    "Estirar o girar la marca",
    "Usar el oro (#D4AF37) como texto largo sobre crema",
  ],
};

const IT: WestaraPublicKitCopy = {
  title: "Cartella stampa",
  description:
    "Loghi, colori e denominazione ufficiali di Westara Software — per stampa e partner.",
  lead: "Materiali e regole brevi per rappresentare Westara Software in modo corretto.",
  nameTitle: "Denominazione",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} è una sola parola, con la W maiuscola — il nome del prodotto. Usi ${WESTARA_BRAND_WORDMARK.softwareEntity} in stampa o SEO quando la categoria deve essere chiara. SaaS tedesco in cloud per il patrimonio familiare — non moda né gioielleria.`,
  logosTitle: "Loghi",
  downloadLabel: "Scarica",
  colorsTitle: "Colori",
  usageTitle: "Uso",
  usageLead:
    "Lasci spazio intorno al marchio. Queste grafiche sono protette: non alteri i file, non implichi un avallo e non le usi come parte di un altro prodotto o ragione sociale.",
  doTitle: "Da fare",
  dontTitle: "Da evitare",
  contactLead: "Domande sull’uso del marchio",
  backHome: "← Inizio",
  downloads: [
    {
      id: "mark-full",
      label: "Logo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Trasparente · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Logo · piccolo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Trasparente · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "Icona dell’app",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Fondo scuro",
      preview: "icon",
    },
    {
      id: "og",
      label: "Immagine per i social",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Blu navy profondo",
      hex: WESTARA_BRAND.navy,
      role: "Principale · wordmark · testo su chiaro",
    },
    {
      name: "Oro caldo",
      hex: WESTARA_BRAND.gold,
      role: "Accento · marchio · non come testo lungo",
    },
    {
      name: "Oro champagne",
      hex: WESTARA_BRAND.goldCta,
      role: "Riempimento solido del pulsante",
    },
  ],
  doItems: [
    "Logo della gru metallica trasparente su superfici chiare e scure",
    "Spazio libero ≥ ¼ dell’altezza del marchio su tutti i lati",
    "Wordmark «Westara» in Inter / sans di sistema se c’è spazio",
    "In stampa e SEO, «Westara Software» per distinguere la categoria",
  ],
  dontItems: [
    "Ricolorare il marchio (né rosa né un unico tono piatto)",
    "Aggiungere ombre, smussi o contorni al glifo",
    "Usare le tessere PWA crema di prova come logo pubblico",
    "Stirare o ruotare il marchio",
    "Usare l’oro (#D4AF37) come testo lungo su crema",
  ],
};

const RU: WestaraPublicKitCopy = {
  title: "Пресс-кит",
  description:
    "Официальные логотипы, цвета и написание Westara Software — для прессы и партнёров.",
  lead: "Материалы и короткие правила, чтобы представлять Westara Software точно.",
  nameTitle: "Название",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} — одно слово, с заглавной W: имя продукта. В прессе и SEO используйте ${WESTARA_BRAND_WORDMARK.softwareEntity}, когда нужно сразу понять категорию. Немецкий облачный SaaS для портфеля и управления капиталом — не мода и не ювелирные изделия.`,
  logosTitle: "Логотипы",
  downloadLabel: "Скачать",
  colorsTitle: "Цвета",
  usageTitle: "Использование",
  usageLead:
    "Оставьте вокруг знака воздух. Эти графические материалы охраняются: не меняйте файлы, не создавайте впечатление поддержки и не включайте их в название другого продукта или компании.",
  doTitle: "Можно",
  dontTitle: "Нельзя",
  contactLead: "Вопросы по использованию бренда",
  backHome: "← На главную",
  downloads: [
    {
      id: "mark-full",
      label: "Логотип",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Прозрачный · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Логотип · маленький",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Прозрачный · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "Иконка приложения",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Тёмная подложка",
      preview: "icon",
    },
    {
      id: "og",
      label: "Картинка для соцсетей",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Глубокий navy",
      hex: WESTARA_BRAND.navy,
      role: "Основной · название · текст на светлом",
    },
    {
      name: "Тёплое золото",
      hex: WESTARA_BRAND.gold,
      role: "Акцент · знак · не для длинного текста",
    },
    {
      name: "Шампанское золото",
      hex: WESTARA_BRAND.goldCta,
      role: "Сплошная заливка кнопки",
    },
  ],
  doItems: [
    "Прозрачный металлический журавль на светлом и тёмном фоне",
    "Свободное поле ≥ ¼ высоты знака со всех сторон",
    "Надпись «Westara» шрифтом Inter / системным гротеском, если есть место",
    "В прессе и SEO — «Westara Software», чтобы отделить категорию",
  ],
  dontItems: [
    "Перекрашивать знак (ни в розовый, ни в плоский однотон)",
    "Добавлять тени, фаски или обводку к глифу",
    "Использовать светлые кремовые PWA-плитки как публичный логотип",
    "Растягивать или поворачивать знак",
    "Использовать золото (#D4AF37) как длинный текст на кремовом фоне",
  ],
};

const FR: WestaraPublicKitCopy = {
  title: "Dossier de presse",
  description:
    "Logos, couleurs et dénomination officiels de Westara Software — pour la presse et les partenaires.",
  lead: "Éléments et règles courtes pour représenter Westara Software avec justesse.",
  nameTitle: "Nom",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} s’écrit en un mot, avec un W majuscule — le nom du produit. Utilisez ${WESTARA_BRAND_WORDMARK.softwareEntity} dans la presse ou le SEO lorsque la catégorie doit être claire. SaaS allemand dans le cloud pour le patrimoine familial — ni mode ni joaillerie.`,
  logosTitle: "Logos",
  downloadLabel: "Télécharger",
  colorsTitle: "Couleurs",
  usageTitle: "Usage",
  usageLead:
    "Laissez de l’air autour de la marque. Ces visuels sont protégés : n’altérez pas les fichiers, n’impliquez pas un soutien et ne les intégrez pas au nom d’un autre produit ou d’une autre société.",
  doTitle: "À faire",
  dontTitle: "À éviter",
  contactLead: "Questions sur l’usage de la marque",
  backHome: "← Accueil",
  downloads: [
    {
      id: "mark-full",
      label: "Logo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Transparent · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Logo · petit",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Transparent · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "Icône de l’app",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Fond sombre",
      preview: "icon",
    },
    {
      id: "og",
      label: "Image pour les réseaux",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Bleu marine profond",
      hex: WESTARA_BRAND.navy,
      role: "Principal · nom · texte sur fond clair",
    },
    {
      name: "Or chaud",
      hex: WESTARA_BRAND.gold,
      role: "Accent · signe · pas pour un long texte",
    },
    {
      name: "Or champagne",
      hex: WESTARA_BRAND.goldCta,
      role: "Remplissage plein du bouton",
    },
  ],
  doItems: [
    "Grue métallique transparente sur fond clair ou sombre",
    "Marge libre ≥ ¼ de la hauteur du signe, de tous les côtés",
    "Nom « Westara » en Inter / police système s’il y a la place",
    "Dans la presse et le SEO, « Westara Software » pour distinguer la catégorie",
  ],
  dontItems: [
    "Recolorier le signe (ni rose, ni aplat monochrome)",
    "Ajouter des ombres, des biseaux ou un contour au glyphe",
    "Utiliser les tuiles PWA crème d’essai comme logo public",
    "Étirer ou faire pivoter le signe",
    "Utiliser l’or (#D4AF37) comme long texte sur crème",
  ],
};

const NL: WestaraPublicKitCopy = {
  title: "Perskit",
  description:
    "Officiële logo’s, kleuren en schrijfwijze van Westara Software — voor pers en partners.",
  lead: "Bestanden en korte regels om Westara Software juist weer te geven.",
  nameTitle: "Naam",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} is één woord, met een hoofdletter W — de productnaam. Gebruik ${WESTARA_BRAND_WORDMARK.softwareEntity} in pers of SEO wanneer de categorie duidelijk moet zijn. Duitse cloud-SaaS voor gezinsvermogen — geen mode of juwelen.`,
  logosTitle: "Logo’s",
  downloadLabel: "Downloaden",
  colorsTitle: "Kleuren",
  usageTitle: "Gebruik",
  usageLead:
    "Geef het merkteken lucht. Deze beelden zijn beschermd: wijzig de bestanden niet, wek geen indruk van steun en gebruik ze niet in de naam van een ander product of bedrijf.",
  doTitle: "Wel",
  dontTitle: "Niet",
  contactLead: "Vragen over merkgebruik",
  backHome: "← Start",
  downloads: [
    {
      id: "mark-full",
      label: "Logo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Transparant · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Logo · klein",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Transparant · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "App-pictogram",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Donkere plaat",
      preview: "icon",
    },
    {
      id: "og",
      label: "Afbeelding voor sociale media",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Diep marineblauw",
      hex: WESTARA_BRAND.navy,
      role: "Primair · naam · tekst op licht",
    },
    {
      name: "Warm goud",
      hex: WESTARA_BRAND.gold,
      role: "Accent · teken · niet als lopende tekst",
    },
    {
      name: "Champagnegoud",
      hex: WESTARA_BRAND.goldCta,
      role: "Vulling van de knop",
    },
  ],
  doItems: [
    "Transparante metalen kraanvogel op lichte en donkere achtergrond",
    "Vrije ruimte ≥ ¼ van de tekenhoogte aan alle kanten",
    "Wordmark «Westara» in Inter / systeemschreefloos als er ruimte is",
    "In pers en SEO «Westara Software» om de categorie te onderscheiden",
  ],
  dontItems: [
    "Het teken herkleuren (niet roze, geen vlakke eentoon)",
    "Schaduwen, facet of omlijning aan het glief toevoegen",
    "Lichte crème PWA-tegels als publiek logo gebruiken",
    "Het teken oprekken of draaien",
    "Goud (#D4AF37) als lange tekst op crème gebruiken",
  ],
};

const DA: WestaraPublicKitCopy = {
  title: "Pressekit",
  description:
    "Officielle logoer, farver og navngivning for Westara Software — til presse og partnere.",
  lead: "Materialer og korte regler, så Westara Software vises korrekt.",
  nameTitle: "Navn",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} er ét ord med stort W — produktnavnet. Brug ${WESTARA_BRAND_WORDMARK.softwareEntity} i presse eller SEO, når kategorien skal være tydelig. Tysk cloud-SaaS til husstandsformue — ikke mode eller smykker.`,
  logosTitle: "Logoer",
  downloadLabel: "Download",
  colorsTitle: "Farver",
  usageTitle: "Brug",
  usageLead:
    "Giv mærket luft. Grafikken er beskyttet: ændr ikke filerne, antyd ikke en anbefaling, og brug dem ikke som del af et andet produkt- eller firmanavn.",
  doTitle: "Gør",
  dontTitle: "Undgå",
  contactLead: "Spørgsmål om brug af brandet",
  backHome: "← Hjem",
  downloads: [
    {
      id: "mark-full",
      label: "Logo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Gennemsigtigt · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Logo · lille",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Gennemsigtigt · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "App-ikon",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Mørk plade",
      preview: "icon",
    },
    {
      id: "og",
      label: "Billede til sociale medier",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Dyb marineblå",
      hex: WESTARA_BRAND.navy,
      role: "Primær · navn · tekst på lyst",
    },
    {
      name: "Varmt guld",
      hex: WESTARA_BRAND.gold,
      role: "Accent · mærke · ikke som brødtekst",
    },
    {
      name: "Champagneguld",
      hex: WESTARA_BRAND.goldCta,
      role: "Udfyldning af knap",
    },
  ],
  doItems: [
    "Gennemsigtig metaltrane på lys og mørk baggrund",
    "Fri plads ≥ ¼ af mærkehøjden på alle sider",
    "Wordmark «Westara» i Inter / systemsans, hvis der er plads",
    "I presse og SEO «Westara Software» for at skelne kategorien",
  ],
  dontItems: [
    "Farve mærket om (ikke pink, ikke en flad entone)",
    "Tilføje skygger, facet eller streg om glyffen",
    "Bruge lyse creme PWA-fliser som offentligt logo",
    "Strække eller dreje mærket",
    "Bruge guld (#D4AF37) som lang tekst på creme",
  ],
};

const PL: WestaraPublicKitCopy = {
  title: "Pakiet prasowy",
  description:
    "Oficjalne logo, kolory i pisownia Westara Software — dla prasy i partnerów.",
  lead: "Materiały i krótkie zasady, żeby przedstawiać Westara Software poprawnie.",
  nameTitle: "Nazwa",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} to jedno słowo, z wielkim W — nazwa produktu. Używaj ${WESTARA_BRAND_WORDMARK.softwareEntity} w prasie lub SEO, gdy kategoria musi być jasna. Niemiecki chmurowy SaaS do majątku domowego — nie moda i nie biżuteria.`,
  logosTitle: "Logo",
  downloadLabel: "Pobierz",
  colorsTitle: "Kolory",
  usageTitle: "Użycie",
  usageLead:
    "Zostaw znakowi powietrze. Te grafiki są chronione: nie zmieniaj plików, nie sugeruj poparcia i nie włączaj ich do nazwy innego produktu lub firmy.",
  doTitle: "Wolno",
  dontTitle: "Nie wolno",
  contactLead: "Pytania o użycie marki",
  backHome: "← Start",
  downloads: [
    {
      id: "mark-full",
      label: "Logo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Przezroczyste · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Logo · małe",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Przezroczyste · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "Ikona aplikacji",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Ciemna płyta",
      preview: "icon",
    },
    {
      id: "og",
      label: "Obraz do mediów społecznościowych",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Głęboki granat",
      hex: WESTARA_BRAND.navy,
      role: "Główny · nazwa · tekst na jasnym",
    },
    {
      name: "Ciepłe złoto",
      hex: WESTARA_BRAND.gold,
      role: "Akcent · znak · nie jako długi tekst",
    },
    {
      name: "Złoto szampańskie",
      hex: WESTARA_BRAND.goldCta,
      role: "Wypełnienie przycisku",
    },
  ],
  doItems: [
    "Przezroczysty metalowy żuraw na jasnym i ciemnym tle",
    "Wolne pole ≥ ¼ wysokości znaku ze wszystkich stron",
    "Wordmark «Westara» w Inter / systemowym sans, jeśli jest miejsce",
    "W prasie i SEO «Westara Software», żeby odróżnić kategorię",
  ],
  dontItems: [
    "Przekolorowywać znaku (ani na różowo, ani na płaski jeden odcień)",
    "Dodawać cieni, fazowania albo obrysu do glifu",
    "Używać jasnych kremowych kafelków PWA jako publicznego logo",
    "Rozciągać albo obracać znaku",
    "Używać złota (#D4AF37) jako długiego tekstu na kremie",
  ],
};

const PT: WestaraPublicKitCopy = {
  title: "Dossier de imprensa",
  description:
    "Logótipos, cores e grafia oficiais da Westara Software — para imprensa e parceiros.",
  lead: "Materiais e regras curtas para representar a Westara Software com rigor.",
  nameTitle: "Nome",
  nameBody: `${WESTARA_BRAND_WORDMARK.name} é uma só palavra, com W maiúsculo — o nome do produto. Use ${WESTARA_BRAND_WORDMARK.softwareEntity} na imprensa ou no SEO quando a categoria tiver de ficar clara. SaaS alemão na nuvem para património familiar — não é moda nem joalharia.`,
  logosTitle: "Logótipos",
  downloadLabel: "Descarregar",
  colorsTitle: "Cores",
  usageTitle: "Utilização",
  usageLead:
    "Dê ar à marca. Estes gráficos são protegidos: não altere os ficheiros, não sugira um apoio oficial e não os use como parte de outro produto ou firma.",
  doTitle: "Faça",
  dontTitle: "Evite",
  contactLead: "Questões sobre o uso da marca",
  backHome: "← Início",
  downloads: [
    {
      id: "mark-full",
      label: "Logótipo",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Transparente · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Logótipo · pequeno",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Transparente · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "Ícone da aplicação",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Fundo escuro",
      preview: "icon",
    },
    {
      id: "og",
      label: "Imagem para redes",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Azul-marinho profundo",
      hex: WESTARA_BRAND.navy,
      role: "Principal · nome · texto sobre claro",
    },
    {
      name: "Ouro quente",
      hex: WESTARA_BRAND.gold,
      role: "Acento · marca · não como texto longo",
    },
    {
      name: "Ouro champanhe",
      hex: WESTARA_BRAND.goldCta,
      role: "Preenchimento do botão",
    },
  ],
  doItems: [
    "Grou metálico transparente sobre fundos claros e escuros",
    "Espaço livre ≥ ¼ da altura da marca em todos os lados",
    "Wordmark «Westara» em Inter / sans do sistema se houver espaço",
    "Na imprensa e no SEO, «Westara Software» para distinguir a categoria",
  ],
  dontItems: [
    "Recolorir a marca (nem rosa nem um tom plano único)",
    "Acrescentar sombras, biséis ou contornos ao glifo",
    "Usar as peças PWA creme de ensaio como logótipo público",
    "Esticar ou rodar a marca",
    "Usar o ouro (#D4AF37) como texto longo sobre creme",
  ],
};

const EL: WestaraPublicKitCopy = {
  title: "Πακέτο τύπου",
  description:
    "Επίσημα λογότυπα, χρώματα και ονομασία του Westara Software — για τον Τύπο και συνεργάτες.",
  lead: "Υλικό και σύντομοι κανόνες για να παρουσιάζεται το Westara Software σωστά.",
  nameTitle: "Όνομα",
  nameBody: `Το ${WESTARA_BRAND_WORDMARK.name} είναι μία λέξη, με κεφαλαίο W — το όνομα του προϊόντος. Χρησιμοποιήστε το ${WESTARA_BRAND_WORDMARK.softwareEntity} στον Τύπο ή στο SEO όταν η κατηγορία πρέπει να είναι σαφής. Γερμανικό cloud SaaS για οικογενειακή περιουσία — όχι μόδα ούτε κοσμήματα.`,
  logosTitle: "Λογότυπα",
  downloadLabel: "Λήψη",
  colorsTitle: "Χρώματα",
  usageTitle: "Χρήση",
  usageLead:
    "Αφήστε χώρο γύρω από το σήμα. Τα γραφικά προστατεύονται: μην αλλάζετε τα αρχεία, μην υπαινίσσεστε υποστήριξη και μην τα εντάσσετε στο όνομα άλλου προϊόντος ή εταιρείας.",
  doTitle: "Κάντε",
  dontTitle: "Μην κάνετε",
  contactLead: "Ερωτήσεις για τη χρήση του σήματος",
  backHome: "← Αρχική",
  downloads: [
    {
      id: "mark-full",
      label: "Λογότυπο",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.markFull),
      meta: "Διάφανο · 800px",
      preview: "mark",
    },
    {
      id: "mark-128",
      label: "Λογότυπο · μικρό",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.mark),
      meta: "Διάφανο · 128px",
      preview: "mark",
    },
    {
      id: "icon-dark",
      label: "Εικονίδιο εφαρμογής",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.iconDark),
      meta: "Σκούρα πλάκα",
      preview: "icon",
    },
    {
      id: "og",
      label: "Εικόνα για κοινωνικά δίκτυα",
      href: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
      meta: "1200 × 630",
      preview: "og",
    },
  ],
  colors: [
    {
      name: "Βαθύ ναυτικό μπλε",
      hex: WESTARA_BRAND.navy,
      role: "Κύριο · όνομα · κείμενο σε ανοιχτό φόντο",
    },
    {
      name: "Ζεστό χρυσό",
      hex: WESTARA_BRAND.gold,
      role: "Τονισμός · σήμα · όχι ως μακρύ κείμενο",
    },
    {
      name: "Χρυσό σαμπανί",
      hex: WESTARA_BRAND.goldCta,
      role: "Γέμισμα κουμπιού",
    },
  ],
  doItems: [
    "Διάφανο μεταλλικό σήμα γερανού σε ανοιχτό και σκούρο φόντο",
    "Ελεύθερο περιθώριο ≥ ¼ του ύψους του σήματος από όλες τις πλευρές",
    "Λεκτικό σήμα «Westara» σε Inter / συστημικό sans αν υπάρχει χώρος",
    "Στον Τύπο και το SEO, «Westara Software» για να ξεχωρίζει η κατηγορία",
  ],
  dontItems: [
    "Μην επαναχρωματίζετε το σήμα (ούτε ροζ ούτε επίπεδο μονόχρωμο)",
    "Μην προσθέτετε σκιές, λοξότμηση ή περίγραμμα στο γλύφο",
    "Μην χρησιμοποιείτε τα κρεμ πλακίδια PWA δοκιμής ως δημόσιο λογότυπο",
    "Μην τεντώνετε ή περιστρέφετε το σήμα",
    "Μην χρησιμοποιείτε το χρυσό (#D4AF37) ως μακρύ κείμενο σε κρεμ",
  ],
};

const KIT_BY_LOCALE: Record<WestaraPublicKitLocale, WestaraPublicKitCopy> = {
  en: EN,
  de: DE,
  es: ES,
  fr: FR,
  it: IT,
  pt: PT,
  nl: NL,
  da: DA,
  pl: PL,
  el: EL,
  ru: RU,
};

export function resolveWestaraPublicKitLocale(
  locale: string | undefined | null,
): WestaraPublicKitLocale {
  if (!locale) return "en";
  const code = locale.toLowerCase().split(/[-_]/)[0] ?? "";
  if (code in KIT_BY_LOCALE) return code as WestaraPublicKitLocale;
  return "en";
}

export function getWestaraPublicKitCopy(
  locale: string | undefined | null,
): WestaraPublicKitCopy {
  return KIT_BY_LOCALE[resolveWestaraPublicKitLocale(locale)];
}
